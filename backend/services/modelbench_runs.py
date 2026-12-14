"""Process-local ModelBench slots. Only request admission advances a slot."""
import hashlib
import json
import shutil
import threading
import uuid


class RunConflict(ValueError):
    def __init__(self, message, status=409, **fields):
        super().__init__(message)
        self.status = status
        self.fields = fields


def discard_artifacts(task_id, task):
    # Only an internally allocated, completed task ever gets a directory.
    folder = task.get("_folder")
    if folder and folder.name == task_id and not folder.is_symlink():
        shutil.rmtree(folder, ignore_errors=True)


def identity(task):
    return {k: task[k] for k in ("task_id", "kind", "data_id", "base_task_id", "model_name") if k in task}


def successful_entry(task, model):
    if not task or task.get("status") != "complete":
        return None
    if task["kind"] == "training":
        entry = task["result"].get(model)
    else:
        entry = task["result"] if task["model_name"] == model else None
    if not entry or "artifact_metadata" not in entry or entry.get("error"):
        return None
    return entry


def verified_model(task, model, entry):
    """Read once so the bytes sent are exactly the ones whose digest was checked."""
    folder = task["_folder"]
    tuning = task["kind"] == "tuning"
    filename = f"{'tuned_model' if tuning else 'model'}_{model}.pkl"
    metadata = entry["artifact_metadata"]
    expected = {**identity(task), "model_name": model, "model_file": filename,
                "artifact_kind": "tuned_model" if tuning else "trained_model"}
    path = folder / filename
    sidecar = folder / (filename + ".metadata.json")
    if (folder.name != task["task_id"] or folder.is_symlink() or path.is_symlink() or sidecar.is_symlink()
            or entry.get("download_path") != filename or entry.get("metadata_path") != sidecar.name
            or any(metadata.get(k) != v for k, v in expected.items())):
        raise ValueError("Artifact identity mismatch")
    raw = sidecar.read_bytes()
    if hashlib.sha256(raw).hexdigest() != entry["metadata_sha256"] or json.loads(raw) != metadata:
        raise ValueError("Artifact metadata mismatch")
    payload = path.read_bytes()
    if not payload or hashlib.sha256(payload).hexdigest() != metadata["model_sha256"]:
        raise ValueError("Artifact digest mismatch")
    return payload


class ModelBenchRuns:
    """Serialize short state transitions, never fitting, rendering or file reads."""

    def __init__(self, scopes, data, tasks):
        self.scopes = scopes
        self.data = data
        self.tasks = tasks
        self.lock = threading.RLock()

    def _discard_unfinished(self, task_ids):
        # Workers own any unpublished files and remove them in their finally blocks.
        for task_id in task_ids:
            task = task_id and self.tasks.get(task_id)
            if task and task["status"] in ("pending", "running"):
                self.tasks.discard(task_id)

    def begin_data(self, scope, *, keep_upload=False):
        with self.lock:
            state = self.scopes.get(scope, {})
            self._discard_unfinished(state.get("slots", {}).values())
            files = state.get("files") if keep_upload else None
            generation = str(uuid.uuid4())
            self.scopes[scope] = {"generation": generation, "files": files, "slots": {}, "reserved": {}}
            return generation, files

    def finish_data(self, scope, generation, *, files=None, data_id=None, processed=None):
        with self.lock:
            state = self.scopes.get(scope, {})
            if state.get("generation") != generation:
                return False
            if files is not None:
                state["files"] = files
            if processed is not None:
                self.data[data_id] = {"scope": scope, "processed_data": processed}
                state["data_id"] = data_id
            self.scopes[scope] = state
            return True

    def _data(self, state, scope, data_id):
        if not data_id or data_id != state.get("data_id"):
            return None
        stored = self.data.get(data_id)
        if stored and stored.get("scope") == scope:
            return stored.get("processed_data")
        return None

    def _slot(self, scope, kind, params):
        state = self.scopes.get(scope, {})
        data_id = params.get("data_id")
        if not isinstance(data_id, str) or not data_id:
            raise RunConflict("A processed data_id is required.", 400)
        data = self._data(state, scope, data_id)
        if not data:
            raise RunConflict("The requested training data is stale or not owned by this session. Process the data again.", 403)
        slot = None
        if kind == "tuning":
            slot = params.get("model_name")
            base = params.get("base_task_id")
            if not isinstance(slot, str) or not slot or not isinstance(base, str) or not base:
                raise RunConflict("Tuning requires model_name and base_task_id.", 400)
            if not successful_entry(self.get(scope, base), slot) or state["slots"].get(None) != base:
                raise RunConflict("The selected base fit is no longer current.")
        elif kind != "training":
            raise RunConflict("Select training or tuning.", 400)
        return state, slot, data

    def reserve(self, scope, params):
        kind = params.get("type")
        with self.lock:
            state, slot, _ = self._slot(scope, kind, params)
            current = state["slots"].get(slot)
            if "expected_task_id" not in params:
                raise RunConflict("expected_task_id is required.", 400)
            if params["expected_task_id"] != current:
                raise RunConflict("The current attempt changed. Refresh or retry.", current_task_id=current)
            task_id = str(uuid.uuid4())
            reservation = dict(task_id=task_id, kind=kind, data_id=state["data_id"])
            if slot:
                reservation.update(model_name=slot, base_task_id=state["slots"][None])
            self._discard_unfinished([current] if slot else state["slots"].values())
            # Repeated cancellations should not evict fitted tasks from history.
            state["slots"] = {**(state["slots"] if slot else {}), slot: task_id}
            state["reserved"] = {**(state["reserved"] if slot else {}), slot: reservation}
            self.scopes[scope] = state
            return dict(reservation)

    def _protected_tasks(self, live_ids):
        """Under the registry lock, preserve current work across all sessions."""
        protected = set()
        for scope, state in self.scopes.items():
            slots = state["slots"]
            if slots.get(None) in live_ids and self._data(state, scope, state.get("data_id")):
                protected.update(slots.values())
        return protected

    def claim(self, scope, kind, params):
        with self.lock:
            state, slot, data = self._slot(scope, kind, params)
            task_id = params.get("task_id")
            if not isinstance(task_id, str) or not task_id:
                raise RunConflict("Reserve a task_id before submitting.", 400)
            task = state["reserved"].get(slot)
            if not task or task["task_id"] != task_id or task["kind"] != kind:
                raise RunConflict("The reservation is unavailable. Reserve a new attempt.")
            state["reserved"] = {k: v for k, v in state["reserved"].items() if k != slot}
            self.scopes[scope] = state
            try:
                admitted = self.tasks.admit(
                    task_id, {**task, "_scope": scope, "status": "pending"},
                    protected=self._protected_tasks, expires_with=task.get("base_task_id"),
                )
            except KeyError as exc:  # The base expired between validation and admission.
                if not slot or exc.args != (task["base_task_id"],):
                    raise
                raise RunConflict("The base fit expired. Train again before tuning.") from None
            if not admitted:
                if slot and self.tasks.max_entries < 2:
                    raise RunConflict("Tuning needs two task slots. Ask the operator to raise the task limit.")
                raise RunConflict("ModelBench is at capacity. Retry later when a task slot is free.")
            return identity(task), data

    def get(self, scope, task_id, *, history=False):
        with self.lock:
            task = self.tasks.get(task_id) if isinstance(task_id, str) else None
            if not task or task.get("_scope") != scope or task.get("task_id") != task_id:
                return None
            if history:
                return task if task["status"] == "complete" else None
            state = self.scopes.get(scope, {})
            if (state.get("slots", {}).get(task.get("model_name")) != task_id
                    or not self._data(state, scope, task["data_id"])):
                self._discard_unfinished([task_id])
                return None
            if task["kind"] == "tuning":
                base = self.get(scope, task["base_task_id"])
                if not successful_entry(base, task["model_name"]):
                    self._discard_unfinished([task_id])
                    return None
            return task

    def update(self, task_id, **fields):
        """Late work can neither publish historical evidence nor revive an evicted task."""
        with self.lock:
            task = self.tasks.get(task_id)
            if (not task or task["status"] not in ("pending", "running")
                    or not self.get(task["_scope"], task_id)):
                return False
            try:
                # Progress must not extend tuning past its base. Completed evidence
                # has its own retention period for explicit historical downloads.
                active = fields.get("status", task["status"]) in ("pending", "running")
                self.tasks.update(task_id, expires_with=task.get("base_task_id") if active else None, **fields)
                return True
            except KeyError:  # TTL boundary
                return False

    def status(self, scope):
        with self.lock:
            state = self.scopes.get(scope, {})
            slots = state.get("slots", {})
            if any(slot and (self.get(scope, task_id) or {}).get("status") == "complete"
                   for slot, task_id in slots.items()):
                return "model_tuned"
            if (self.get(scope, slots.get(None)) or {}).get("status") == "complete":
                return "models_trained"
            if self._data(state, scope, state.get("data_id")):
                return "features_processed"
            return "data_uploaded" if state.get("files") else "empty"

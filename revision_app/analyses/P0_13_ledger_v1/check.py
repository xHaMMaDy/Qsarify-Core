"""Isolated prospective tests, or synthetic before/after probes with --probe."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

out = Path(__file__).resolve().parent
backend = out.parents[2] / "backend"
env = {k: os.environ[k] for k in (
    "SYSTEMROOT", "WINDIR", "COMSPEC", "PATH", "PATHEXT", "SYSTEMDRIVE",
    "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS",
) if k in os.environ}
guard = """
import socket
def deny(*args, **kwargs):
    raise AssertionError("No network in offline tests")
socket.socket.connect = socket.socket.connect_ex = socket.create_connection = socket.getaddrinfo = deny
"""
probe = """
import json, platform, numpy as np, pandas as pd, sklearn, scipy, pytest, rdkit
from experiments.run_benchmark import evaluate_model
print(platform.python_version(), np.__version__, pd.__version__, sklearn.__version__,
      scipy.__version__, pytest.__version__, rdkit.__version__)
for truth,pred,scores in [
    ([1]*6,[1]*6,None), ([0,1],[0,0],[[.6,.6]]*2),
    ([0,1],[1,0],[[0.,1.],[1.,0.]]), ([],[],None),
]:
    class Model:
        classes_ = [0,1]
        def predict(self, X): return pred
        if scores is not None:
            def predict_proba(self, X): return np.asarray(scores)
    try:
        p = evaluate_model(Model(),pd.DataFrame(index=range(len(truth))),pd.Series(truth))
        print({k:p.get(k) for k in ('confusion_matrix','balanced_accuracy','specificity','mcc','roc_auc','metric_reasons')})
        json.dumps(p, allow_nan=False)
        print("finite")
    except ValueError as error:
        print(type(error).__name__,str(error))
"""
with tempfile.TemporaryDirectory(dir=out) as tmp:
    for key in ("TMP TEMP TMPDIR HOME USERPROFILE LOCALAPPDATA APPDATA MPLCONFIGDIR XDG_CACHE_HOME "
                "QSARIFY_RUNTIME_DIR QSARIFY_MODEL_ARTIFACT_ROOT QSARIFY_LOG_DIR").split():
        env[key] = tmp
    for key in ("LOKY_MAX_CPU_COUNT OMP_NUM_THREADS OPENBLAS_NUM_THREADS MKL_NUM_THREADS NUMEXPR_NUM_THREADS "
                "PYTHON_DOTENV_DISABLED PYTEST_DISABLE_PLUGIN_AUTOLOAD PYTHONDONTWRITEBYTECODE PYTHONUTF8").split():
        env[key] = "1"
    env.update(QSARIFY_QUEUE_WORKERS="0", QSARIFY_MODEL_WORKER_URL="", FLASK_ENV="development",
               FLASK_SECRET_KEY="synthetic-only", MPLBACKEND="Agg")
    cmd = [backend / ".venv/Scripts/python.exe", "-B", "-c"]
    if sys.argv[1:] == ["--probe"]:
        cmd.append(guard + probe)
    else:
        cmd.extend([guard + "import pytest,sys; sys.exit(pytest.main(sys.argv[1:]))", "-q", "-p",
                    "no:cacheprovider", "--basetemp", Path(tmp)/"pt", "--tb=short",
                    "tests/test_experiment_binary_support.py", "tests/test_benchmark_runner.py",
                    "tests/test_binary_support.py"])
    subprocess.run(cmd, cwd=backend, env=env, check=True)

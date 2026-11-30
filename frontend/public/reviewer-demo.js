(() => {
  "use strict";

  const stepButtons = Array.from(document.querySelectorAll("[data-step]"));
  const panels = Array.from(document.querySelectorAll("[data-panel]"));
  const previousButton = document.getElementById("previous-step");
  const nextButton = document.getElementById("next-step");
  const count = document.getElementById("step-count");
  let activeStep = 0;

  function showStep(nextStep) {
    activeStep = Math.max(0, Math.min(stepButtons.length - 1, nextStep));

    stepButtons.forEach((button, index) => {
      button.classList.toggle("is-active", index === activeStep);
      button.classList.toggle("is-visited", index < activeStep);
      if (index === activeStep) {
        button.setAttribute("aria-current", "step");
      } else {
        button.removeAttribute("aria-current");
      }
    });

    panels.forEach((panel, index) => {
      panel.hidden = index !== activeStep;
      panel.classList.remove("is-entering");
    });
    const activePanel = panels[activeStep];
    if (activePanel) {
      requestAnimationFrame(() => activePanel.classList.add("is-entering"));
      activePanel.addEventListener("animationend", () => activePanel.classList.remove("is-entering"), { once: true });
    }

    previousButton.disabled = activeStep === 0;
    nextButton.disabled = activeStep === stepButtons.length - 1;
    nextButton.textContent = activeStep === stepButtons.length - 1 ? "End of demo" : "Next step";
    count.textContent = `Step ${activeStep + 1} of ${stepButtons.length}`;
  }

  stepButtons.forEach((button) => {
    button.addEventListener("click", () => showStep(Number(button.dataset.step)));
  });

  previousButton.addEventListener("click", () => showStep(activeStep - 1));
  nextButton.addEventListener("click", () => showStep(activeStep + 1));
  showStep(0);
})();

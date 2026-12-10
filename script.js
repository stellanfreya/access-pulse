const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".site-nav");

menuToggle.addEventListener("click", () => {
  const isExpanded = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isExpanded));
  navigation.classList.toggle("is-open", !isExpanded);
});

navigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    menuToggle.setAttribute("aria-expanded", "false");
    navigation.classList.remove("is-open");
  }
});

document.querySelectorAll("[data-package]").forEach((link) => {
  link.addEventListener("click", () => {
    const goal = document.querySelector("#main-goal");
    goal.dataset.package = link.dataset.package;
  });
});

document.querySelector("#intake-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const siteUrl = new URL(form.elements["site-url"].value);
  const businessType = form.elements["business-type"].value;
  const goal = form.elements["main-goal"].value;
  const selectedPackage = form.elements["main-goal"].dataset.package;
  const date = new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(new Date());
  const content = [
    "ACCESSPULSE STUDIO — YOUR ACCESSIBILITY STARTING POINT",
    `Prepared ${date}`,
    "",
    `Website: ${siteUrl.href}`,
    `Business: ${businessType}`,
    `Priority: ${goal}`,
    ...(selectedPackage ? [`Package of interest: ${selectedPackage}`] : []),
    "",
    "SUGGESTED FIRST CHECKS",
    "1. Try navigating your homepage and main menu with only the keyboard.",
    "2. Check that form fields have clear labels and helpful error messages.",
    "3. Review text contrast and ensure images have useful alternative text.",
    "",
    "These are useful starting questions, not a site audit or a compliance assessment.",
    "This brief was generated in your browser. No enquiry has been sent or stored."
  ].join("\n");
  const file = new Blob([content], { type: "text/plain;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(file);
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = "accesspulse-action-plan.txt";
  document.body.append(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  URL.revokeObjectURL(downloadUrl);
  document.querySelector("#form-message").textContent =
    "Your action-plan brief has been downloaded. It stays on your device; no message was sent.";
  form.reset();
  delete form.elements["main-goal"].dataset.package;
});

document.querySelector("#current-year").textContent = String(new Date().getFullYear());

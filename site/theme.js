// Applies the saved theme before the page paints.
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
  // Storage can be disabled; the system colour scheme is used instead.
}

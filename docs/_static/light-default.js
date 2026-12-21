// Open on the light "paper" look of the game's credits page. The theme toggle still works and is remembered.
try {
  if (!localStorage.getItem("theme")) {
    localStorage.setItem("theme", "light");
    document.body.dataset.theme = "light";
  }
} catch (e) {}

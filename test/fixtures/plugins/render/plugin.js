// Fixture: renders a card into its container, then fills it by id.
CrossPoint.registerPlugin(async (container, api) => {
  container.innerHTML = '<h2>Fixture</h2><p id="fx-status"></p><button id="fx-go">Go</button>';
  document.getElementById('fx-status').textContent = 'Hello from ' + api.name;
  document.getElementById('fx-go').onclick = () => {
    document.getElementById('fx-status').textContent = 'Clicked';
  };
});

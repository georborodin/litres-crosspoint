// Fixture for the docs example: reads its config, asks the API who is signed in.
CrossPoint.registerPlugin(async (container, api) => {
  const config = await (await fetch('/download?path=' + encodeURIComponent('/.crosspoint/litres.json'))).json();
  const res = await api.relay('GET', config.api + '/users/me', { 'Session-Id': config.sid }, '');
  const user = JSON.parse(res.body).payload.data;
  document.getElementById('who').textContent = 'Signed in as ' + user.profile.first_name;
});

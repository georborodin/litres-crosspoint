// Fixture: writes its config with api.writeFile and reads it back the way
// plugins do, through the device's /download endpoint.
function b64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

CrossPoint.registerPlugin(async (container, api) => {
  const path = '/.crosspoint/files-fixture.json';
  await api.writeFile(path, b64(JSON.stringify({ greeting: 'Привет' })));
  const config = await (await fetch('/download?path=' + encodeURIComponent(path))).json();
  const listing = await (await fetch('/api/files?path=/Books')).json();
  container.innerHTML = config.greeting + ' / ' + listing.map((f) => f.name).join(',');
});

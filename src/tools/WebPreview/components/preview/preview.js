(() => {
  const landscape = document.getElementById('landscape');
  const portrait = document.getElementById('portrait');
  const studio = document.getElementById('studio');
  const dimensions = document.getElementById('dimensions');
  function setOrientation(isLandscape) {
    const width = isLandscape ? 780 : 360;
    const height = isLandscape ? 360 : 780;
    const label = isLandscape ? 'Landscape' : 'Portrait';
    document.body.dataset.orientation = label.toLowerCase();
    studio.width = width;
    studio.height = height;
    studio.title = 'EPStudio pada viewport Galaxy S22 ' + label.toLowerCase();
    dimensions.textContent = width + ' × ' + height + ' CSS px · ' + label;
    landscape.setAttribute('aria-pressed', String(isLandscape));
    portrait.setAttribute('aria-pressed', String(!isLandscape));
  }
  landscape.addEventListener('click', () => setOrientation(true));
  portrait.addEventListener('click', () => setOrientation(false));
})();

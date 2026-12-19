// Runs before the page is drawn, so a saved dark theme never flashes light (and light never flashes dark).
// The theme is light unless the user picked dark with the theme button; the OS / browser preference is ignored.
document.documentElement.setAttribute('data-bs-theme', localStorage.getItem('mill.theme') === 'dark' ? 'dark' : 'light');

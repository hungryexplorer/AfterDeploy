export function render(text) {
  const result = document.querySelector('#result')
  // Keep the renderer's build identity observable, and its chunk unique per release.
  result.dataset.release = import.meta.env.VITE_RELEASE || 'A'
  result.textContent = text
  result.hidden = false
  document.querySelector('#waiting').hidden = true
}

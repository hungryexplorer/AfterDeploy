const draft = document.querySelector('#draft')
const preview = document.querySelector('#preview')
const save = new URLSearchParams(location.search).get('recover') === 'save'
const key = 'tideletter:017'
const restored = save && sessionStorage.getItem(key)

const release = document.querySelector('#release')
release.textContent = import.meta.env.VITE_RELEASE || 'A'
release.toggleAttribute('data-next', release.textContent === 'B')
draft.value = restored || ''
if (save) sessionStorage.removeItem(key)

function update(isRestored) {
  const words = draft.value.match(/\S+/g)?.length || 0
  document.querySelector('#count').textContent = words + (words === 1 ? ' word' : ' words')
  const status = document.querySelector('#status')
  status.textContent = isRestored ? 'Draft restored' : draft.value ? 'Unsaved draft' : 'Empty draft'
  status.className = isRestored ? 'restored' : draft.value ? 'unsaved' : ''
  document.querySelector('#result').hidden = true
  document.querySelector('#waiting').hidden = false
}

update(restored)
draft.addEventListener('input', () => update(false))
preview.addEventListener('click', async () => {
  // Only the first preview needs a new chunk. A stale tab still requests the old URL.
  const renderer = await import('./preview.js').catch(() => {
    if (save) sessionStorage.setItem(key, draft.value)
    location.reload()
  })
  renderer?.render(draft.value)
})

const yours = document.querySelector('[data-yours]')
const picks = [...yours.querySelectorAll('[data-face]')]
let touched = false

function pick(style) {
  yours.dataset.style = style
  for (const button of picks) {
    button.setAttribute('aria-pressed', String(button.dataset.face === style))
  }
}

for (const button of picks) {
  button.addEventListener('click', () => {
    touched = true
    pick(button.dataset.face)
  })
}

// Turns over once by itself, so nobody misses that there are two sets.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        seen.disconnect()
        setTimeout(() => touched || pick('marks'), 1600)
      }
    },
    { threshold: 0.7 }
  )
  seen.observe(yours)
}

// Drive real Clack prompts through a pipe without relying on a desktop console.
Object.defineProperty(process.stdin, 'isTTY', { value: true })
process.stdin.setRawMode = () => process.stdin
Object.defineProperties(process.stdout, {
  isTTY: { value: true },
  columns: { value: 100 },
  rows: { value: 40 },
})

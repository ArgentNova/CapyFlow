// Only for synthetic repositories where the fixture explicitly chooses this checkout.
export function currentDraft(cf, ...args) {
  const { currentBranch, initial } = cf('workspace', 'options')
  args.push('--branch', currentBranch, '--mode', initial ? 'initial' : 'current')
  if (!initial) args.push('--base', `refs/heads/${currentBranch}`)
  const { token } = cf(...args, '--preview')
  return cf(...args, '--approve', token)
}

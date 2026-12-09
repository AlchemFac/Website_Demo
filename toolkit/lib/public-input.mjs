/** A secondary guard, not a replacement for full secret scanning and review. */
export function assertPublicText(value) {
  if (typeof value !== 'string') throw new Error('Expected public text');
  if (
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bgh[pousr]_[a-zA-Z0-9]{20,}|\bgithub_pat_[a-zA-Z0-9_]{30,}|\b(?:sk|rk)_live_[a-zA-Z0-9]{16,}|\b(?:password|api[_-]?secret|private[_-]?key)\s*[:=]\s*\S+/i.test(
      value,
    )
  )
    throw new Error('Potential credential in public content');
  return value;
}

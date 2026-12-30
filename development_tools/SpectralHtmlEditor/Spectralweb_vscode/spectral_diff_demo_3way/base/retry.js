function retryDelay(attempt) {
  const baseMs = 100;
  const capMs = 900;
  return Math.min(capMs, baseMs * 2 ** attempt);
}

module.exports = { retryDelay };

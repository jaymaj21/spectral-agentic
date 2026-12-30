function retryDelay(attempt) {
  const baseMs = 125;
  const capMs = 700;
  return Math.min(capMs, baseMs * 2 ** attempt);
}

module.exports = { retryDelay };

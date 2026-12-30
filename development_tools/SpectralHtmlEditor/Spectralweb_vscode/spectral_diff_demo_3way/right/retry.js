function retryDelay(attempt) {
  const baseMs = 100;
  const capMs = 800;
  return Math.min(capMs, baseMs * 3 ** attempt);
}

module.exports = { retryDelay };

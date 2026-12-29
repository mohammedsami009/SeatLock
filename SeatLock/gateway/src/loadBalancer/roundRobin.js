/**
 * ============================================================
 * Round Robin Load Balancer
 * ============================================================
 *
 * WHAT IS ROUND ROBIN?
 * --------------------
 * Round Robin is the simplest load-balancing algorithm.
 * It cycles through a list of backend servers one-by-one,
 * sending each new request to the next server in the list.
 * After the last server is reached, it wraps back to the first.
 *
 *   Targets: [A, B, C]
 *   Request 1 → A
 *   Request 2 → B
 *   Request 3 → C
 *   Request 4 → A   ← wraps around
 *   Request 5 → B
 *   ...
 *
 * WHY A FACTORY FUNCTION?
 * -----------------------
 * `createRoundRobin` is a factory — it returns an object with
 * methods instead of using global mutable state. This means:
 *   - Each service (User, Product, etc.) can have its own
 *     independent round-robin counter.
 *   - Easy to unit-test in isolation.
 *   - Trivial to swap for a different algorithm (e.g. weighted)
 *     by returning the same interface from a different factory.
 *
 * INTERFACE CONTRACT
 * ------------------
 *   const lb = createRoundRobin(targets);
 *   lb.getNext()   → string   (next target URL)
 *   lb.getState()  → { currentIndex, totalTargets, targets }
 *   lb.reset()     → void     (resets counter to 0)
 * ============================================================
 */

/**
 * Creates a new Round Robin load balancer for the given list of targets.
 *
 * @param {string[]} targets - Array of backend URLs, e.g.
 *   ['http://localhost:5002', 'http://localhost:5004', 'http://localhost:5005']
 *
 * @returns {{
 *   getNext: () => { url: string, instanceNumber: number },
 *   getState: () => { currentIndex: number, totalTargets: number, targets: string[] },
 *   reset: () => void
 * }}
 *
 * @throws {Error} If targets is empty or not an array.
 */
export const createRoundRobin = (targets) => {
  // ── Guard clauses ──────────────────────────────────────────
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new Error(
      '[RoundRobin] targets must be a non-empty array of URL strings.'
    );
  }

  /**
   * The index of the server that will handle the NEXT request.
   * This is the single piece of mutable state in the entire module.
   * It lives inside the closure — not on the global object.
   *
   * @type {number}
   */
  let currentIndex = 0;

  // ── Public API ─────────────────────────────────────────────

  /**
   * Returns the next target URL in round-robin order and
   * advances the internal counter.
   *
   * HOW IT WORKS:
   *   1. Read `currentIndex` — this is the server to use NOW.
   *   2. Advance the counter: (currentIndex + 1) % total
   *      The modulo (%) operator ensures the index wraps back to 0
   *      after the last server, creating the "round" in round-robin.
   *   3. Return the chosen target and its human-readable instance number.
   *
   * @returns {{ url: string, instanceNumber: number }}
   */
  const getNext = () => {
    // Snapshot the current index before advancing
    const selectedIndex = currentIndex;

    // Advance — wrap around using modulo arithmetic
    // e.g. with 3 targets: 0→1→2→0→1→2→...
    currentIndex = (currentIndex + 1) % targets.length;

    return {
      url: targets[selectedIndex],
      instanceNumber: selectedIndex + 1  // 1-based for human-readable logs
    };
  };

  /**
   * Returns a read-only snapshot of the balancer's current state.
   * Useful for debugging, admin endpoints, and test assertions.
   *
   * @returns {{ currentIndex: number, totalTargets: number, targets: string[] }}
   */
  const getState = () => ({
    currentIndex,                    // index that will be used on the NEXT call
    totalTargets: targets.length,
    targets: [...targets]            // defensive copy — caller cannot mutate internals
  });

  /**
   * Resets the counter back to 0.
   * Useful for testing or after a deployment with new instances.
   */
  const reset = () => {
    currentIndex = 0;
  };

  // Return the public interface
  return { getNext, getState, reset };
};

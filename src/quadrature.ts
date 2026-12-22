// Positive Gauss–Legendre nodes and weights for the 10-point rule on [-1,1].
const nodes = [
  0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717,
]
const weights = [
  0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881,
]

export function integrate10(integrand: (x: number) => number, end: number, width: number) {
  let sum = 0
  for (let l = 0; l < end; l += width) {
    const half = Math.min(width / 2, (end - l) / 2),
      mid = l + half
    for (let i = 0; i < nodes.length; i++) {
      const delta = half * nodes[i]
      sum += half * weights[i] * (integrand(mid - delta) + integrand(mid + delta))
    }
  }
  return sum
}

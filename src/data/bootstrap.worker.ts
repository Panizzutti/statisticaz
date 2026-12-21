import { bootstrap, type BootstrapStat } from './analysis'

type Job = { data: number[]; stat: BootstrapStat; draws: number; seed: number }

self.onmessage = ({ data: { data, stat, draws, seed } }: MessageEvent<Job>) => {
  try {
    const result = bootstrap(data, stat, draws, seed, (done) => self.postMessage({ done }))
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}

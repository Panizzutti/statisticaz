import { calculate, type Request } from './calculus'
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    self.postMessage({ answer: calculate(data) })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'This expression could not be calculated.',
    })
  }
}

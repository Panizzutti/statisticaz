import { buildModel, type Incoming, type Outgoing } from './variableModel'
let active: ReturnType<typeof buildModel> | undefined
self.onmessage = ({ data }: MessageEvent<Incoming & { id: number }>) => {
  const reply = (message: Outgoing) => self.postMessage({ ...message, id: data.id })
  try {
    if (data.type === 'define') {
      active = buildModel(data)
      reply({ type: 'model', data: active.data })
    } else if (active) {
      reply({ type: 'value', data: active.query(data.target, data.region, data.shown) })
    }
  } catch (error) {
    reply({ type: 'error', error: (error as Error).message })
  }
}

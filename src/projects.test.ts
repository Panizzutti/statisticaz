import { test, expect } from 'vitest'
import { fresh, readProject } from './projects'
import { simulate } from './models'
import { newDist } from './probability'
import { examples } from './data/table'
import { bayesDefaults } from './data/bayes'
test('round-trips the common document and every sample table', () => {
  for (const data of Object.values(examples)) {
    const doc = {
      ...fresh('Normal μ & σ'),
      dist: newDist(fresh().dist, 'poisson', true),
      data: { ...data, bayes: bayesDefaults('binomial') },
    }
    expect(readProject(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
  }
})
test('opens a v1.1 variable model without changing shared parents', () => {
  const old = {
    schema_version: '1.1',
    title: 'Shared',
    seed: 42,
    nodes: [
      { id: 'X', family: 'Normal', parameters: { sigma: 1, mu: 0 }, parents: [] },
      { id: 'Y', operation: 'sum', parameters: {}, parents: ['X', 'X'] },
    ],
  }
  const doc = readProject(old)
  expect(doc.sim.source).toBe('X ~ Normal(0, 1)\nY = X + X')
  expect(simulate(doc.sim.source, 100, doc.sim.seed)[1].exact?.variance).toBe(4)
})
test('rejects models with an absent distribution or impossible parameters', () => {
  const doc = fresh()
  const delist = { ...doc.dist, list: [] }
  expect(() => readProject({ ...doc, dist: delist })).toThrow()
  expect(() =>
    readProject({ ...doc, dist: { ...doc.dist, list: [{ ...doc.dist.list[0], values: [0, -2] }] } }),
  ).toThrow()
})

test('upgrades the earlier untouched demo and keeps user-authored definitions and seeds', () => {
  const old = {
    ...fresh(),
    page: 'dist',
    sim: { source: 'X ~ Normal(0, 1)\nY = X^2', seed: 42, count: 10000, target: '' },
  }
  expect(readProject(old)).toEqual(fresh())
  const user = { ...old, sim: { ...old.sim, source: 'Z ~ Normal(1,2)', seed: 73 } }
  expect(readProject(user)).toEqual({ ...user, sim: { ...user.sim, revision: 2 } })
})

import { test, expect } from 'vitest'
import { fresh, readProject, restoreProject } from './projects'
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

test('only replaces the untouched two-law starter during automatic restore', () => {
  const old = {
    ...fresh(),
    sim: {
      source: 'm = 4\nv = 10\nX ~ GammaDifferenceMV(m, v)\nY ~ CMPmv(m, v)',
      shown: ['X', 'Y'],
      revision: 2,
      region: { mode: 'between', a: 2, b: 6, p: 0.95 },
      count: 10000,
      seed: 42,
      target: 'X',
    },
  }
  expect(restoreProject(old)).toEqual(fresh())
  expect(readProject(old)).toEqual(old)
  for (const edited of [
    { ...old, name: 'My comparison' },
    { ...old, page: 'graph' },
    { ...old, sim: { ...old.sim, source: old.sim.source.replace('m = 4', 'm = 5') } },
    { ...old, sim: { ...old.sim, region: { ...old.sim.region, b: 7 } } },
    { ...old, sim: { ...old.sim, shown: ['X'] } },
    { ...old, graph: { ...old.graph, grid: !old.graph.grid } },
    { ...old, data: { ...old.data, rows: [['2', '3']] } },
  ])
    expect(restoreProject(edited)).toEqual(edited)
})

test('round-trips custom slider limits and only renames the untouched previous starter', () => {
  const doc = fresh()
  const previous = {
    ...doc,
    sim: { ...doc.sim, source: doc.sim.source.replace('GammaDiffPoissonMV', 'GammaDifferenceMV') },
  }
  expect(restoreProject(previous)).toEqual(doc)
  const edited = {
    ...previous,
    sim: { ...previous.sim, ranges: { m: { lo: 1, hi: 50 } } },
    dist: { ...doc.dist, list: [{ ...doc.dist.list[0], ranges: { mu: { lo: -25, hi: 42 } } }] },
  }
  expect(restoreProject(edited)).toEqual(edited)
  expect(readProject(JSON.parse(JSON.stringify(edited)))).toEqual(edited)
  expect(() => readProject({ ...doc, sim: { ...doc.sim, ranges: { m: { lo: 3, hi: 3 } } } })).toThrow()
})

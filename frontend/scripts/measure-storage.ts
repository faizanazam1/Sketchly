/**
 * Stored bytes per 1,000 Shapes, before and after compaction, read straight from Postgres
 * (the Board's update_log rows and its snapshot). Local only: it needs the database.
 *
 *   npm run measure:storage
 *
 * For each workload, a fresh local server and database hold one Board with one Participant.
 * Compaction is kept out of the way (COMPACTION_THRESHOLD is huge) until the Participant leaves,
 * which is the last-Participant save that writes the snapshot and clears the log.
 *
 * Workloads:
 *   rectangles   1,000 rectangles, one Commit each
 *   freehand     1,000 freehand strokes of 40 points each, one Commit each
 *   edit-heavy   1,000 rectangles, then every Shape moved three times and each move undone:
 *                7,000 Commits, 1,000 Shapes left
 */
import pg from 'pg'
import { createBoard } from '../src/api'
import type { BoardModel } from '../src/board/BoardModel'
import { errorMessage, round, sleep, writeResult } from './lib/common'
import { connect, type Participant } from './lib/clients'
import { startLocalServer } from './lib/server'

const SHAPES = 1000
const STROKE_POINTS = 40

interface Bytes {
  readonly logRows: number
  readonly logBytes: number
  readonly snapshotBytes: number
}

async function readBytes(databaseUrl: string, boardId: string): Promise<Bytes> {
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    const log = await client.query<{ rows: string; bytes: string }>(
      'SELECT count(*) AS rows, coalesce(sum(octet_length("update")), 0) AS bytes FROM update_log WHERE board_id = $1',
      [boardId],
    )
    const snapshot = await client.query<{ bytes: string }>(
      'SELECT coalesce(max(octet_length(state)), 0) AS bytes FROM snapshots WHERE board_id = $1',
      [boardId],
    )
    return {
      logRows: Number(log.rows[0].rows),
      logBytes: Number(log.rows[0].bytes),
      snapshotBytes: Number(snapshot.rows[0].bytes),
    }
  } finally {
    await client.end()
  }
}

/** Polls until the log holds `rows` entries, or until it has been unchanged for ~3 s (then it is reported as is). */
async function waitForFlush(databaseUrl: string, boardId: string, rows: number): Promise<Bytes> {
  let last = await readBytes(databaseUrl, boardId)
  let stableSince = performance.now()
  const deadline = performance.now() + 120_000
  while (last.logRows !== rows && performance.now() < deadline) {
    await sleep(250)
    const next = await readBytes(databaseUrl, boardId)
    if (next.logRows !== last.logRows) stableSince = performance.now()
    last = next
    if (performance.now() - stableSince > 3000 && last.logRows > 0) break
  }
  return last
}

/** Waits until the last-Participant save has written a snapshot and cleared the log. */
async function waitForCompaction(databaseUrl: string, boardId: string): Promise<Bytes> {
  const deadline = performance.now() + 30_000
  let last = await readBytes(databaseUrl, boardId)
  while (!(last.snapshotBytes > 0 && last.logRows === 0) && performance.now() < deadline) {
    await sleep(100)
    last = await readBytes(databaseUrl, boardId)
  }
  if (!(last.snapshotBytes > 0 && last.logRows === 0)) throw new Error(`Board was not compacted: ${JSON.stringify(last)}`)
  return last
}

type Workload = (model: BoardModel) => number

/** Runs one workload and returns the number of Commits it made. */
const WORKLOADS: Record<string, { description: string; run: Workload }> = {
  rectangles: {
    description: '1,000 rectangles, one Commit each',
    run: (model) => {
      for (let i = 0; i < SHAPES; i++) {
        model.createShape({ kind: 'rectangle', x: (i % 40) * 30, y: Math.floor(i / 40) * 30, width: 24, height: 24 })
      }
      return SHAPES
    },
  },
  freehand: {
    description: `1,000 freehand strokes of ${STROKE_POINTS} points each, one Commit each`,
    run: (model) => {
      for (let i = 0; i < SHAPES; i++) {
        const points: [number, number, number][] = []
        for (let p = 0; p < STROKE_POINTS; p++) {
          points.push([(i % 40) * 25 + Math.sin(p / 4) * 10 + p, Math.floor(i / 40) * 25 + Math.cos(p / 5) * 10 + p / 2, 0.5])
        }
        model.createShape({ kind: 'freehand', points })
      }
      return SHAPES
    },
  },
  'edit-heavy': {
    description: '1,000 rectangles, then each moved three times and each move undone (7,000 Commits)',
    run: (model) => {
      const ids: string[] = []
      for (let i = 0; i < SHAPES; i++) {
        ids.push(model.createShape({ kind: 'rectangle', x: (i % 40) * 30, y: Math.floor(i / 40) * 30, width: 24, height: 24 }))
      }
      let commits = SHAPES
      for (const id of ids) {
        for (let move = 0; move < 3; move++) {
          const shape = model.getShape(id)
          if (!shape) throw new Error(`Shape ${id} missing`)
          model.transformShapes([{ id, x: shape.x + 1, y: shape.y + 1, width: shape.width, height: shape.height }])
          commits++
        }
        for (let move = 0; move < 3; move++) {
          model.undo()
          commits++
        }
      }
      return commits
    },
  },
}

interface WorkloadResult {
  readonly workload: string
  readonly description: string
  readonly shapes: number
  readonly commits: number
  readonly logRowsBeforeCompaction: number
  readonly beforeBytes: number
  readonly afterBytes: number
  readonly beforeBytesPer1000Shapes: number
  readonly afterBytesPer1000Shapes: number
  readonly reductionPercent: number
}

async function runWorkload(name: string): Promise<WorkloadResult> {
  const spec = WORKLOADS[name]
  const server = await startLocalServer({ COMPACTION_THRESHOLD: '100000' })
  let participant: Participant | undefined
  try {
    const board = await createBoard(server.baseUrl)
    participant = await connect(server.baseUrl, board.editSecret)
    const commits = spec.run(participant.model)
    const shapes = participant.model.getShapes().length

    const before = await waitForFlush(server.databaseUrl, board.boardId, commits)
    participant.close()
    participant = undefined
    const after = await waitForCompaction(server.databaseUrl, board.boardId)

    const beforeBytes = before.logBytes + before.snapshotBytes
    const per = (bytes: number) => round((bytes / shapes) * 1000, 0)
    return {
      workload: name,
      description: spec.description,
      shapes,
      commits,
      logRowsBeforeCompaction: before.logRows,
      beforeBytes,
      afterBytes: after.snapshotBytes,
      beforeBytesPer1000Shapes: per(beforeBytes),
      afterBytesPer1000Shapes: per(after.snapshotBytes),
      reductionPercent: round(100 * (1 - after.snapshotBytes / beforeBytes), 1),
    }
  } finally {
    participant?.close()
    await server.stop()
  }
}

async function main(): Promise<void> {
  const results: WorkloadResult[] = []
  for (const name of Object.keys(WORKLOADS)) {
    console.log(`Measuring ${name} ...`)
    results.push(await runWorkload(name))
  }
  console.log('| Workload | Shapes | Commits | Log rows before | Bytes per 1,000 Shapes before compaction | Bytes per 1,000 Shapes after compaction | Reduction |')
  console.log('|---|---:|---:|---:|---:|---:|---:|')
  for (const r of results) {
    console.log(
      `| ${r.workload} | ${r.shapes} | ${r.commits} | ${r.logRowsBeforeCompaction} | ${r.beforeBytesPer1000Shapes.toLocaleString('en-US')} | ${r.afterBytesPer1000Shapes.toLocaleString('en-US')} | ${r.reductionPercent}% |`,
    )
  }
  const file = writeResult('storage', {
    target: 'local (Postgres 16 via DATABASE_URL, throwaway database)',
    definition: 'bytes = octet_length of update_log.update rows plus the snapshot state for the Board; after = snapshot only, once the last Participant has left',
    workloads: results,
  })
  console.log(`\nResults written to ${file}`)
}

main().catch((error: unknown) => {
  console.error(errorMessage(error))
  process.exitCode = 1
})

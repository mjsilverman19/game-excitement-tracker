import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bracketGames } from '../src/js/components/cfp-bracket.js';

const { games } = JSON.parse(readFileSync(new URL('../public/data/cfb/2025/playoffs.json', import.meta.url)));
const all = new Set(Array.from({ length: 11 }, (_, i) => i + 1));

test('strict view exposes only the original field and first-round ratings', () => {
    const matches = bracketGames(2025, games, new Set());
    assert.equal(new Set(matches.flatMap(m => m.teams.filter(Boolean).map(t => t.seed))).size, 12);
    assert.ok(matches.every(m => !m.scores && !m.winner));
    assert.ok(matches.slice(4).every(m => !m.rating && !m.complete));
    assert.ok(matches.slice(0, 4).every(m => m.rating));
});

test('a reveal advances one winner without exposing the next result', () => {
    const matches = bracketGames(2025, games, new Set([1]));
    assert.equal(matches[4].teams[1].name, 'Alabama');
    assert.equal(matches[4].scores, null);
    assert.equal(matches[5].teams[1], null);
    assert.equal(matches[8].teams[0], null);
});

test('all 11 games resolve regardless of order and non-playoff bowls', () => {
    const matches = bracketGames(2025, [...games].reverse(), all);
    assert.ok(matches.every(m => m.winner));
    assert.equal(matches[10].winner.name, 'Indiana');
    assert.equal(matches[10].teams[1].name, 'Miami');
});

test('unplayed games cannot advance and byes keep their seeds', () => {
    const empty = bracketGames(2026, [], all);
    assert.deepEqual(empty.slice(4, 8).map(m => m.teams[0].seed), [1, 4, 2, 3]);
    assert.ok(empty.every(m => !m.complete && !m.winner));
    const game = { playoffRound: 'First Round', homeTeam: 'Texas', awayTeam: 'Boise St', homeScore: 3, awayScore: 6 };
    assert.equal(bracketGames(2026, [{ ...game, completed: false }], all)[1].winner, null);
    assert.equal(bracketGames(2026, [game], all)[5].teams[1].seed, 12);
});

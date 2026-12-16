import { fetchStaticData } from '../services/api.js';

// Selection-day order, independent of final scores, rankings and game order.
// NCAA brackets: Dec 7, 2025 and Dec 6, 2026. Add each field after selection.
const fields = {
    2025: ['Indiana', 'Ohio State', 'Georgia', 'Texas Tech', 'Oregon', 'Ole Miss',
        'Texas A&M', 'Oklahoma', 'Alabama', 'Miami', 'Tulane', 'James Madison'],
    2026: ['Georgia', 'Utah', 'Notre Dame', 'Wake Forest', 'Texas', 'Tennessee',
        'Miami', 'BYU', 'Indiana', 'Texas Tech', 'Iowa', 'Boise State']
};

const rounds = ['First Round', 'Quarterfinal', 'Semifinal', 'Championship'];
const headings = ['First round', 'Quarterfinals', 'Semifinals', 'National championship'];
// Positive numbers are seeds. Negative numbers refer to earlier game numbers.
const paths = [
    [8, 9], [5, 12], [7, 10], [6, 11],
    [1, -1], [4, -2], [2, -3], [3, -4],
    [-5, -6], [-7, -8], [-9, -10]
];

function teamKey(name) {
    return String(name).replace(/ St\.?$/, ' State').replace(/^JMU$/, 'James Madison')
        .replace(/^Miami \(FL\)$/, 'Miami');
}

// Build only the information the viewer may see. Hidden winners never enter
// later matchups, even in assistive text or attributes.
export function bracketGames(year, games, revealed) {
    const field = fields[year];
    if (!field) return [];
    const matches = [];
    for (const [index, sources] of paths.entries()) {
        const round = index < 4 ? 0 : index < 8 ? 1 : index < 10 ? 2 : 3;
        const teams = sources.map(source => source > 0
            ? { seed: source, name: field[source - 1] }
            : matches[-source - 1].winner);
        const game = teams.every(Boolean) && games.find(g =>
            g.playoffRound === rounds[round] && g.completed !== false &&
            Number.isFinite(g.homeScore) && Number.isFinite(g.awayScore) && g.homeScore !== g.awayScore &&
            teams.every(t => [teamKey(g.homeTeam), teamKey(g.awayTeam)].includes(t.name)));
        const id = index + 1;
        const scores = game && revealed.has(id)
            ? teams.map(t => t.name === teamKey(game.homeTeam) ? game.homeScore : game.awayScore)
            : null;
        matches.push({
            id, round, teams, sources, scores, complete: Boolean(game),
            rating: Number.isFinite(game?.excitement) ? game.excitement.toFixed(1) : null,
            winner: scores ? teams[Number(scores[1] > scores[0])] : null
        });
    }
    return matches;
}

function renderMatch(match) {
    const { id, teams, scores, sources, winner, rating, complete, round } = match;
    const rows = teams.map((team, i) => {
        if (!team) return `<div class="cfp-team cfp-tbd">Winner of G${-sources[i]}</div>`;
        const won = team === winner;
        return `<div class="cfp-team ${won ? 'cfp-won' : ''}">
            <span class="cfp-seed">${team.seed}</span>${team.name}
            ${round === 1 && i === 0 && !scores ? '<small>Bye</small>' : ''}
            ${scores ? `<strong>${won ? '✓ ' : ''}${scores[i]}</strong>` : ''}
        </div>`;
    }).join('');
    const action = scores ? 'Hide result' : 'Reveal result';
    const control = complete
        ? `<button type="button" data-match="${id}" aria-label="${action} for game ${id}">${action}</button>`
        : teams.every(Boolean) ? 'Awaiting result' : 'Awaiting winners';
    return `<article class="cfp-match" aria-label="Game ${id}">
        ${rows}<footer>G${id} ${rating ? `<b>GEI ${rating}</b>` : ''}${control}</footer>
    </article>`;
}

async function loadResults(season) {
    const data = await fetchStaticData('CFB', season, 'playoffs');
    if (data?.success && Array.isArray(data.games)) return data.games;
    const response = await fetch('/api/games', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sport: 'CFB', season, week: 'playoffs', seasonType: '3' })
    });
    if (!response.ok) throw new Error('CFP results unavailable');
    const result = await response.json();
    if (!result.success || !Array.isArray(result.games)) throw new Error('Invalid CFP results');
    return result.games;
}

export function initBracket() {
    const dialog = document.createElement('dialog');
    dialog.id = 'cfp';
    dialog.setAttribute('aria-labelledby', 'cfpTitle');
    dialog.innerHTML = `
        <header><h2 id="cfpTitle">College Football Playoff</h2>
            <select aria-label="Bracket season"></select>
            <button type="button" id="cfpClose" aria-label="Close bracket">×</button>
        </header>
        <div class="cfp-tools">
            <p id="cfpStatus" role="status"></p>
            <button type="button" id="cfpToggle"></button>
        </div>
        <div class="cfp-scroll" tabindex="0" role="region" aria-label="Playoff rounds">
            <div class="cfp-tree"></div>
        </div>`;
    document.body.append(dialog);
    const select = dialog.querySelector('select');
    const tree = dialog.querySelector('.cfp-tree');
    const toggle = dialog.querySelector('#cfpToggle');
    const status = dialog.querySelector('#cfpStatus');
    let games = [];
    let revealed = new Set();
    let request = 0;

    function draw() {
        const matches = bracketGames(select.value, games, revealed);
        const champion = matches[10]?.winner;
        tree.innerHTML = headings.map((heading, round) =>
            `<section><h3>${heading}</h3><div class="cfp-round">
                ${matches.filter(m => m.round === round).map(renderMatch).join('')}
                ${round === 3 && champion ? `<p class="cfp-champ">Champion · ${champion.name}</p>` : ''}
            </div></section>`).join('');
        toggle.hidden = !matches.some(m => m.complete);
        toggle.textContent = revealed.size ? 'Hide all results' : 'Reveal all results';
        status.textContent = revealed.size ? 'Revealed winners advance in the bracket.'
            : 'Results hidden. Reveal a game to advance its winner.';
    }

    async function refresh() {
        const ticket = ++request;
        const year = Number(select.value);
        games = [];
        revealed.clear();
        dialog.querySelector('.cfp-scroll').scrollLeft = 0;
        draw();
        status.textContent = 'Checking for completed games…';
        try {
            const results = await loadResults(year);
            if (ticket !== request) return;
            games = results;
            if (window.spoilerMode === 'scores') revealed = new Set(paths.map((_, i) => i + 1));
            draw();
            if (toggle.hidden) status.textContent = 'No playoff results posted yet.';
        } catch {
            if (ticket === request) status.textContent = 'Results unavailable. Reopen the bracket to retry.';
        }
    }

    tree.addEventListener('click', event => {
        const id = Number(event.target.dataset.match);
        if (!id) return;
        if (revealed.has(id)) {
            revealed.delete(id);
            // Invalidate descendants so re-revealing cannot expose later games.
            paths.forEach((sources, i) => {
                if (sources.some(s => s < 0 && !revealed.has(-s))) revealed.delete(i + 1);
            });
        } else revealed.add(id);
        draw();
        tree.querySelector(`[data-match="${id}"]`)?.focus({ preventScroll: true });
    });
    toggle.onclick = () => {
        revealed = revealed.size ? new Set() : new Set(paths.map((_, i) => i + 1));
        draw();
    };
    select.onchange = refresh;
    dialog.querySelector('#cfpClose').onclick = () => dialog.close();
    dialog.onclose = () => {
        request++;
        tree.replaceChildren();
        revealed.clear();
    };
    document.getElementById('cfpOpen').onclick = () => {
        select.replaceChildren();
        for (const year of Object.keys(fields).reverse()) select.add(new Option(year + ' season', year));
        if (fields[window.selectedSeason]) select.value = window.selectedSeason;
        dialog.showModal();
        refresh();
    };
}

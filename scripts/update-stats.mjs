import { mkdir, writeFile } from 'node:fs/promises';
import { auditTechnologies } from './technology-audit.mjs';

const username = 'AngelJdev';
const token = process.env.GH_TOKEN;
if (!token) throw new Error('GH_TOKEN is required');
const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'AngelJdev-profile', 'X-GitHub-Api-Version': '2022-11-28' };
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`GitHub request failed: ${response.status}`);
  return response.json();
}
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const number = value => new Intl.NumberFormat('es-MX').format(value);
const date = new Date().toISOString().slice(0, 10);
let repositories = [];
for (let page = 1; ; page++) {
  const batch = await request(`https://api.github.com/users/${username}/repos?type=owner&per_page=100&page=${page}`);
  repositories.push(...batch);
  if (batch.length < 100) break;
}
repositories = repositories.filter(repo => !repo.private && !repo.fork && !repo.archived);
const languages = {};
const repositoryData = [];
// Sequential requests keep the job well below secondary API concurrency limits.
for (const repo of repositories) {
  const audit = await auditTechnologies(repo, request);
  const data = audit.languages;
  repositoryData.push({name:repo.name,description:repo.description||'',stars:repo.stargazers_count,updatedAt:repo.pushed_at||repo.updated_at,languages:data,technologies:audit.technologies});
  for (const [name, bytes] of Object.entries(data)) languages[name] = (languages[name] || 0) + bytes;
}
const totalBytes = Object.values(languages).reduce((a, b) => a + b, 0);
const top = Object.entries(languages).sort((a, b) => b[1] - a[1]).slice(0, 6);
const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount weekday}}}}}}`;
const result = await request('https://api.github.com/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { login: username } }) });
if (result.errors?.length || !result.data?.user) throw new Error('Contribution calendar unavailable');
const calendar = result.data.user.contributionsCollection.contributionCalendar;
const weeks = calendar.weeks;
const colors = ['#59cbb5', '#68a6ff', '#d8e98a', '#b49bf5', '#f3b583', '#ed92af'];
const style = `<style>text{font-family:Arial,Helvetica,sans-serif}.title{font-size:22px;font-weight:700;fill:#e8f1f2}.label{font-size:14px;fill:#a9bcc0}.value{font-size:34px;font-weight:700;fill:#dcfa87}.body{font-size:15px;fill:#e8f1f2}.small{font-size:12px;fill:#a9bcc0}</style>`;
const svg = (height, title, content) => `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}" role="img" aria-labelledby="title"><title id="title">${esc(title)}</title><rect x="1" y="1" width="898" height="${height - 2}" rx="16" fill="#102f36" stroke="#29484e"/>${style}${content}</svg>`;
const technologyCounts = new Map();
for (const repo of repositoryData) for (const technology of repo.technologies) {
  const item = technologyCounts.get(technology.name) || {name:technology.name,category:technology.category,count:0};
  item.count++;technologyCounts.set(technology.name,item);
}
const entries = [...technologyCounts.values()].sort((a,b)=>a.category.localeCompare(b.category)||b.count-a.count||a.name.localeCompare(b.name));
const rows = Math.ceil(entries.length/2);
const statsHeight = 240 + rows*29;
let stats = '<text x="30" y="38" class="title">Código y tecnologías de mis proyectos</text>';
stats += `<text x="30" y="64" class="small">${esc(username)} · Código fuente y documentación · Actualizado ${date}</text>`;
const metrics = [['Repositorios públicos',repositories.length],['Contribuciones visibles / año',calendar.totalContributions],['Tecnologías identificadas',entries.length]];
metrics.forEach(([label,value],index)=>{const x=30+index*290;stats+=`<text x="${x}" y="112" class="value">${number(value)}</text><text x="${x}" y="136" class="label">${esc(label)}</text>`;});
stats += '<text x="30" y="175" class="body">Presencia por tecnología: número de proyectos, sin ponderar por tamaño</text>';
entries.forEach((item,index)=>{const column=index<rows?0:1;const row=index%rows;const x=30+column*440;const y=208+row*29;stats+=`<text x="${x}" y="${y}" class="label">${esc(item.name)}</text><rect x="${x+155}" y="${y-10}" width="190" height="9" rx="4" fill="#29484e"/><rect x="${x+155}" y="${y-10}" width="${190*item.count/repositories.length}" height="9" rx="4" fill="${colors[column]}"/><text x="${x+355}" y="${y}" class="small">${item.count} proy.</text>`;});
stats+=`<text x="30" y="${statsHeight-14}" class="small">Incluye tecnologías documentadas o propuestas; excluye entornos virtuales y dependencias.</text>`;
let activity = `<text x="30" y="38" class="title">Constancia en GitHub</text><text x="30" y="64" class="label">Últimos doce meses · ${number(calendar.totalContributions)} contribuciones visibles</text>`;
const maximum = Math.max(1, ...weeks.flatMap(w => w.contributionDays.map(d => d.contributionCount)));
const shades = ['#29454b', '#205e56', '#238671', '#45b99a', '#dcfa87'];
const monthNames = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
let previousMonth = -1;
weeks.forEach((week, index) => {
  const x = 54 + index * 15;
  const firstDate = new Date(week.contributionDays[0].date + 'T12:00:00Z');
  if (firstDate.getUTCMonth() !== previousMonth) { activity += `<text x="${x}" y="89" class="small">${monthNames[firstDate.getUTCMonth()]}</text>`; previousMonth = firstDate.getUTCMonth(); }
  week.contributionDays.forEach(day => {
    const level = day.contributionCount === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(day.contributionCount / maximum * 4)));
    activity += `<rect x="${x}" y="${100 + day.weekday * 15}" width="12" height="12" rx="3" fill="${shades[level]}"><title>${day.date}: ${day.contributionCount} contribuciones</title></rect>`;
  });
});
activity += '<text x="19" y="126" class="small">L</text><text x="19" y="156" class="small">M</text><text x="19" y="186" class="small">V</text><text x="30" y="237" class="small">Fuente: calendario de contribuciones de GitHub</text><text x="667" y="237" class="small">Menos</text>';
shades.forEach((color, index) => { activity += `<rect x="${713 + index * 16}" y="226" width="12" height="12" rx="3" fill="${color}"/>`; });
activity += '<text x="802" y="237" class="small">Más</text>';
await mkdir('assets', { recursive: true });
await writeFile('assets/github-data.json', JSON.stringify({schemaVersion:2,methodology:'source-and-documentation-project-presence',username,generatedAt:new Date().toISOString(),repositories:repositoryData,days:weeks.flatMap(week=>week.contributionDays)}, null, 2));
await writeFile('assets/github-stats.svg', svg(statsHeight, 'Tecnologías de los proyectos de AngelJdev según código y documentación', stats));
await writeFile('assets/github-activity.svg', svg(260, 'Contribuciones visibles de AngelJdev durante los últimos doce meses', activity));
console.log(`Generated profile charts from ${repositories.length} public repositories.`);

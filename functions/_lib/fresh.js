/* The static pages (built from the seed) with the projects and the team of the moment: once the admin has saved, the lists are replaced on the fly,
   so the pages stay complete without JavaScript. page: 'home', 'all', or 'legal' (only the footer changes there). */
import { getData, hasStored } from './store.js';
import seed from '../../data/projects.json';
import { rowsHTML, featuredOf, stepsHTML, tabsHTML, dataJSON, filtersHTML, countText } from '../../shared/render.js';
import { creditLinks, teamRows } from '../../shared/chrome.js';
import { ldHome, ldList, sample } from '../../shared/seo.js';

export async function fresh(res, page, env) {
  if (!(await hasStored(env))) return res;
  const data = await getData(env), list = page === 'home' ? featuredOf(data) : data.projects;
  const ld = page === 'home' ? ldHome(data.team) : ldList(data.projects.filter(p => !sample(p, seed)));
  return new HTMLRewriter()
    .on('#projects', { element: el => { el.setInnerContent(rowsHTML(list, 'fr'), { html: true }); } })
    .on('.fby', { element: el => { el.setInnerContent(creditLinks(data.team), { html: true }); } })
    .on('.names', { element: el => { el.setInnerContent(teamRows(data.team), { html: true }); } })
    .on('#mthSteps', { element: el => { el.setInnerContent(stepsHTML(data.method), { html: true }); } })
    .on('#mthTabs', { element: el => { el.setInnerContent(tabsHTML(data.method), { html: true }); } })
    .on('a.la', { element: el => { const c = el.getAttribute('data-cat'); if (data.projects.some(p => p.category === c)) el.setAttribute('href', '/projets?cat=' + c); else el.removeAttribute('href'); } })
    .on('script#moyo-data', { element: el => { el.setInnerContent(dataJSON({ categories: data.categories, projects: data.projects }), { html: true }); } })
    .on('script[type="application/ld+json"]', { element: el => { el.setInnerContent(dataJSON(ld), { html: true }); } })
    .transform(res);
}

/* /projets?cat=…: the filter is applied by the server too, so the page arrives already filtered and nothing moves when the script comes.
   The words of the filters and the count, in the language of the page, with the projects of the moment. */
export async function pick(res, url, env, lang = 'fr') {
  const data = await getData(env), list = data.projects || [];
  let cat = url.searchParams.get('cat') || 'all';
  if (cat !== 'all' && !(data.categories || []).some(c => c.id === cat)) cat = 'all';
  const n = cat === 'all' ? list.length : list.filter(p => p.category === cat).length;
  return new HTMLRewriter()
    .on('#filters', { element: el => { el.setInnerContent(filtersHTML(data, list, lang, cat), { html: true }); } })
    .on('#count', { element: el => { el.setInnerContent(countText(data, n, cat, lang)); } })
    .on('#projects > li', { element: el => { if (cat !== 'all' && el.getAttribute('data-cat') !== cat) el.setAttribute('hidden', ''); } })
    .on('#empty', { element: el => { if (n) el.setAttribute('hidden', ''); else el.removeAttribute('hidden'); } })
    .transform(res);
}

/**
 * Stand-in for the public company directory (`recherche-entreprises.api.gouv.fr`), started by
 * Playwright: the E2E API searches here (`COMPANY_LOOKUP_BASE_URL`), never on the internet.
 * - a query containing "indispo" answers 503;
 * - "martin" finds two companies, one with several collective agreements (shape of the
 *   fixtures of `apps/api/src/company-lookup.test.ts`);
 * - anything else finds nothing.
 */
import { createServer } from 'node:http';

import { DIRECTORY_STUB_PORT } from './env.ts';

function company(siren: string, name: string, siret: string, idcc: string[], street: string) {
  const siege = {
    siret,
    numero_voie: '12',
    indice_repetition: null,
    type_voie: 'RUE',
    libelle_voie: street,
    complement_adresse: null,
    code_postal: '69007',
    libelle_commune: 'LYON 7E ARRONDISSEMENT',
    liste_idcc: idcc,
    est_siege: true,
    tranche_effectif_salarie: '01',
    statut_diffusion_etablissement: 'O',
  };
  return {
    siren,
    nom_complet: name,
    nom_raison_sociale: name,
    sigle: null,
    activite_principale: '10.71C',
    etat_administratif: 'A',
    statut_diffusion: 'O',
    siege,
    matching_etablissements: [],
  };
}

const MARTIN = [
  company('732829320', 'BOULANGERIE MARTIN', '73282932000074', ['0843'], 'PASTEUR'),
  company('552100554', 'MARTIN ET FILS PLOMBERIE', '55210055400013', ['1597', '1596'], 'GARIBALDI'),
];

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (url.pathname !== '/search') {
    response.writeHead(200).end('ok');
    return;
  }
  const q = (url.searchParams.get('q') ?? '').toLowerCase();
  if (q.includes('indispo')) {
    response.writeHead(503).end();
    return;
  }
  const results = q.includes('martin') ? MARTIN : [];
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ results, total_results: results.length }));
}).listen(DIRECTORY_STUB_PORT, () => {
  process.stdout.write('directory stub ready\n');
});

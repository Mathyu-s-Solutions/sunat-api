// Consulta uno o varios RUC en el padrón de SUNAT:
//   MATHYU_API_KEY=tu_key node examples/consultar-ruc.mjs 20100066603
import { Sunat, MathyuApiError } from 'sunat-api';

const sunat = new Sunat();
const rucs = process.argv.slice(2);
if (!rucs.length) {
  console.error('Uso: node examples/consultar-ruc.mjs <ruc> [...]');
  process.exit(1);
}

for (const ruc of rucs) {
  try {
    const { payload: c } = await sunat.ruc(ruc);
    console.log(`${c.ruc} · ${c.razon_social} · ${c.estado} / ${c.condicion}${c.direccion_fiscal ? ` · ${c.direccion_fiscal}` : ''}`);
  } catch (err) {
    if (err instanceof MathyuApiError) console.log(`${ruc}: ${err.message}`);
    else throw err;
  }
}

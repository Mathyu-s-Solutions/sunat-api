# sunat-api: la API de SUNAT para Node.js y TypeScript

[![npm](https://img.shields.io/npm/v/sunat-api.svg)](https://www.npmjs.com/package/sunat-api)
[![licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](./LICENSE)

Cliente de la **[API de SUNAT de Mathyu's APIs](https://sunat.mathyusolutions.com/)** para facturación electrónica en Perú desde tu sistema: emite facturas, boletas, notas de crédito y débito y guías de remisión electrónicas (con su XML firmado, CDR y PDF), anula comprobantes, y consulta RUC, DNI, tipo de cambio SBS, SIRE y la validez de comprobantes de cualquier emisor.

- Sin dependencias: usa el `fetch` de Node 20+, Bun, Deno o el navegador.
- Tipado completo en TypeScript; funciona con `import` y con `require`.
- Cada emisión va con clave de idempotencia: si se corta la conexión y reintentas, no se duplica el comprobante.

> No es un producto oficial de la SUNAT ni está afiliado a ella. Es el cliente de la API que publica [Mathyu's Solutions](https://mathyusolutions.com) en [sunat.mathyusolutions.com](https://sunat.mathyusolutions.com/).

## Instalación

```bash
npm install sunat-api
```

Necesitas una API key: créala gratis en [sunat.mathyusolutions.com](https://sunat.mathyusolutions.com/pricing). Las pruebas en el ambiente beta de SUNAT no consumen cuota.

## Consultar un RUC o un DNI

```ts
import { Sunat } from 'sunat-api';

const sunat = new Sunat({ apiKey: process.env.MATHYU_API_KEY });

const { payload } = await sunat.ruc('20100066603');
console.log(payload.razon_social, payload.estado, payload.condicion, payload.direccion_fiscal);

const persona = await sunat.dni('12345678'); // solo si la persona tiene RUC: no es una consulta a RENIEC
```

Los datos salen del padrón reducido que SUNAT publica cada día. Más en la [guía para consultar RUC por API](https://sunat.mathyusolutions.com/guias/consultar-ruc-por-api).

## Tipo de cambio SBS

```ts
const { payload } = await sunat.exchangeRate('2026-10-09'); // sin fecha, el último publicado
```

También está el [histórico del tipo de cambio](https://sunat.mathyusolutions.com/tipo-de-cambio) en la web.

## Emitir una factura electrónica

Registra tu empresa una vez (las credenciales SOL y el certificado se guardan cifrados) y emite:

```ts
await sunat.companies.save({
  ruc: '20123456789',
  razon_social: 'MI EMPRESA S.A.C.',
  direccion: 'AV. LOS OLIVOS 123',
  ubigeo: '150101',
  departamento: 'LIMA',
  provincia: 'LIMA',
  distrito: 'LIMA',
  ambiente: 'beta', // pruebas sin costo; 'produccion' cuando estés listo
});

const factura = await sunat.documents.create({
  documento: 'factura',
  serie: 'F001',
  fecha_de_emision: '2026-12-07',
  moneda: 'PEN',
  tipo_operacion: '0101',
  cliente_tipo_de_documento: '6',
  cliente_numero_de_documento: '20100066603',
  cliente_denominacion: 'EMPRESA DE SERVICIOS S.A.C',
  cliente_direccion: 'AV. SAN MARTIN - LIMA',
  items: [
    {
      unidad_de_medida: 'NIU',
      descripcion: 'Nombre del producto',
      cantidad: 2,
      precio_unitario: '300.00', // con IGV; o valor_unitario sin IGV
      porcentaje_igv: 18,
      codigo_tipo_afectacion_igv: '10',
    },
  ],
});

console.log(factura.payload); // estado en SUNAT y enlaces al XML firmado, el CDR y el PDF
```

Sin `numero`, la API usa el siguiente correlativo de la serie. Si tu cuenta tiene varias empresas, pasa el RUC emisor: `new Sunat({ ruc: '20123456789' })` o `{ ruc }` en cada llamada.

Más en la [guía de la API de facturación electrónica en Perú](https://sunat.mathyusolutions.com/guias/api-facturacion-electronica-peru).

## Estado, bajas, resumen diario y guías de remisión

```ts
await sunat.documents.status({ documento: 'factura', serie: 'F001', numero: 123 });

await sunat.documents.void({
  motivo: 'ANULACIÓN DE OPERACIÓN',
  documento_afectado: { documento: 'factura', serie: 'F001', numero: 123 },
});

const { payload } = await sunat.documents.list({ estado: 'ACEPTADO', desde: '2026-12-01' });

await sunat.dispatches.create({ documento: 'guia_remision_remitente', serie: 'T001' /* ... */ });
```

Guías relacionadas: [guía de remisión electrónica por API](https://sunat.mathyusolutions.com/guias/guia-de-remision-electronica-por-api), [anular una factura electrónica](https://sunat.mathyusolutions.com/guias/anular-factura-electronica) y [resumen diario de boletas](https://sunat.mathyusolutions.com/guias/resumen-diario-de-boletas).

## SIRE y validez de comprobantes

```ts
const compras = await sunat.sire.purchases({ period: '202611' }); // RCE
const ventas = await sunat.sire.sales({ period: '202611' }); // RVIE

const validez = await sunat.validity({
  documento: 'factura',
  ruc_emisor: '20553300429',
  serie: 'FF01',
  numero: 2259,
  fecha_de_emision: '2024-07-12',
  total: '3411.38',
});
```

## Errores

```ts
import { MathyuApiError } from 'sunat-api';

try {
  await sunat.ruc('20100066603');
} catch (err) {
  if (err instanceof MathyuApiError) console.log(err.status, err.message, err.body);
}
```

## Opciones

| Opción       | Por defecto                    | Para qué                                          |
| ------------ | ------------------------------ | ------------------------------------------------- |
| `apiKey`     | `process.env.MATHYU_API_KEY`   | Tu API key (cabecera `x-api-key`).                |
| `ruc`        | ninguno                        | RUC emisor por defecto (si tienes varias empresas). |
| `timeout`    | `30000`                        | Milisegundos por intento.                         |
| `maxRetries` | `2`                            | Reintentos ante `429` y `503`.                    |
| `baseUrl`    | la API de producción           | Otro servidor, por ejemplo para pruebas.          |
| `fetch`      | `globalThis.fetch`             | Otro `fetch` (tests, proxy).                      |

## ChatGPT, Claude y Codex

La misma API está disponible como servidor MCP para emitir y consultar desde tu asistente. Mira [cómo conectar SUNAT con ChatGPT y Claude](https://sunat.mathyusolutions.com/mcp).

## Enlaces

- [API de SUNAT](https://sunat.mathyusolutions.com/): qué hace, precios y API key gratis
- [Documentación de la API](https://sunat.mathyusolutions.com/docs) (OpenAPI)
- [Guías](https://sunat.mathyusolutions.com/guias) de facturación electrónica
- También: [shalom-api](https://www.npmjs.com/package/shalom-api) para la [API de Shalom](https://shalom.mathyusolutions.com/) y [olva-api](https://www.npmjs.com/package/olva-api) para la [API de Olva Courier](https://olva.mathyusolutions.com/)

## Licencia

MIT © [Mathyu's Solutions](https://mathyusolutions.com)

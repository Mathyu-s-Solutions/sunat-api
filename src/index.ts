// sunat-api: SDK de la API de SUNAT de Mathyu's APIs (https://sunat.mathyusolutions.com).
// Facturación electrónica, consultas RUC/DNI, tipo de cambio, SIRE y validez de comprobantes.
// No es un producto oficial de la SUNAT ni está afiliado a ella.

import { HttpClient, newIdempotencyKey, type ClientOptions } from './client.js';

export { MathyuApiError, DEFAULT_BASE_URL, type ClientOptions } from './client.js';

/** Todas las respuestas de la API de SUNAT vienen en este sobre. */
export interface SunatResponse<T = unknown> {
  success: boolean;
  message: string;
  payload: T;
}

export interface Taxpayer {
  ruc: string;
  razon_social: string;
  estado: string;
  condicion: string;
  tipo_contribuyente: string;
  direccion_fiscal: string | null;
  ubigeo: string | null;
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
  nombre_comercial: null;
  actividades_economicas: null;
  /** Versión del padrón reducido de SUNAT con el que se respondió. */
  fecha_padron: string;
}

export interface DniLookup {
  dni: string;
  nombre_completo: string;
  ruc: string;
  estado: string;
  condicion: string;
}

export interface ExchangeRate {
  currency_description: string;
  /** Fecha de la cotización (el último día hábil hasta la fecha pedida). */
  date: string;
  purchase: string | null;
  sale: string | null;
  source: 'SBS';
  last_update: string;
}

export type DocumentType = 'factura' | 'boleta' | 'nota_credito' | 'nota_debito';

export interface DocumentItem {
  /** Unidad de medida de SUNAT ("NIU" = unidad, "ZZ" = servicio). */
  unidad_de_medida: string;
  descripcion: string;
  cantidad: string | number;
  /** Sin IGV. Manda este o `precio_unitario`. */
  valor_unitario?: string | number;
  /** Con IGV: el total del ítem es exacto precio × cantidad. */
  precio_unitario?: string | number;
  porcentaje_igv?: string | number;
  /** Catálogo 07 de SUNAT ("10" = gravado). */
  codigo_tipo_afectacion_igv: string;
  nombre_tributo?: string;
  [field: string]: unknown;
}

/** Factura, boleta o nota. Los campos son los de la documentación (https://sunat.mathyusolutions.com/docs). */
export interface DocumentInput {
  documento: DocumentType;
  serie: string;
  /** Sin número, se usa el siguiente correlativo de la serie. */
  numero?: number;
  /** AAAA-MM-DD */
  fecha_de_emision: string;
  moneda: 'PEN' | 'USD' | string;
  tipo_operacion?: string;
  cliente_tipo_de_documento: string;
  cliente_numero_de_documento: string;
  cliente_denominacion: string;
  cliente_direccion?: string;
  items: DocumentItem[];
  total?: string | number;
  [field: string]: unknown;
}

export interface DocumentRef {
  documento: string;
  serie: string;
  numero: number;
}

export interface ListQuery {
  documento?: DocumentType | 'guia_remision_remitente' | 'guia_remision_transportista' | 'resumen_diario' | 'comunicacion_baja';
  serie?: string;
  estado?: 'PENDIENTE' | 'ACEPTADO' | 'RECHAZADO' | 'ANULADO';
  /** AAAA-MM-DD */
  desde?: string;
  hasta?: string;
  /** Documento del cliente. */
  cliente?: string;
  page?: number;
  /** Hasta 100 (por defecto, 20). */
  per_page?: number;
}

export interface SireQuery {
  /** Periodo AAAAMM. */
  period?: string;
  start_date?: string;
  end_date?: string;
  document_type?: string;
  document_ruc?: string;
  page?: number;
  per_page?: number;
  /** Vuelve a pedirle el reporte a SUNAT en vez de usar el guardado. */
  refresh?: boolean;
}

/** Opciones por llamada para las operaciones de una empresa. */
export interface CompanyOptions {
  /** RUC de la empresa emisora. Solo hace falta si tu cuenta tiene más de una. */
  ruc?: string;
}

export interface SunatOptions extends ClientOptions {
  /** RUC por defecto para todas las llamadas (cabecera `x-ruc`). */
  ruc?: string;
}

/**
 * Cliente de la API de SUNAT: facturas, boletas, notas, guías de remisión, bajas, consultas RUC y
 * DNI, tipo de cambio SBS, SIRE (RCE y RVIE) y validez de comprobantes.
 *
 * ```ts
 * import { Sunat } from 'sunat-api';
 * const sunat = new Sunat({ apiKey: process.env.MATHYU_API_KEY });
 * const { payload } = await sunat.ruc('20100066603');
 * ```
 */
export class Sunat {
  private readonly http: HttpClient;
  private readonly ruc_?: string;

  constructor(options: SunatOptions = {}) {
    const { ruc, ...rest } = options;
    this.http = new HttpClient(rest);
    this.ruc_ = ruc;
  }

  private company(o?: CompanyOptions) {
    return { 'x-ruc': o?.ruc ?? this.ruc_ };
  }

  /** Consulta RUC: razón social, estado, condición y domicilio fiscal (padrón reducido de SUNAT). */
  ruc(ruc: string): Promise<SunatResponse<Taxpayer>> {
    return this.http.request('GET', `/sunat/ruc/${encodeURIComponent(ruc)}`);
  }

  /** Consulta DNI: nombre de la persona si tiene RUC (no es una consulta a RENIEC). */
  dni(dni: string): Promise<SunatResponse<DniLookup>> {
    return this.http.request('GET', `/sunat/dni/${encodeURIComponent(dni)}`);
  }

  /** Tipo de cambio SBS (dólar y euro), una entrada por moneda. Sin fecha, el último publicado. */
  exchangeRate(date?: string): Promise<SunatResponse<Record<string, ExchangeRate>>> {
    return this.http.request('GET', '/sunat/exchange-rate', { query: { date } });
  }

  /** Catálogos de SUNAT que usa la API (unidades, afectación del IGV, etc.). */
  catalogs(): Promise<SunatResponse> {
    return this.http.request('GET', '/sunat/catalogs');
  }

  /** Comprobantes electrónicos de tu empresa. */
  readonly documents = {
    /**
     * Emite una factura, boleta o nota: la calcula, la firma, la envía a SUNAT y devuelve el estado con
     * los enlaces al XML, el CDR y el PDF. Va con clave de idempotencia (generada si no la pasas), así
     * que reintentar no duplica el comprobante.
     */
    create: (input: DocumentInput, options: CompanyOptions & { idempotencyKey?: string } = {}): Promise<SunatResponse> =>
      this.http.request('POST', '/sunat/documents', {
        body: input,
        headers: { ...this.company(options), 'idempotency-key': options.idempotencyKey ?? newIdempotencyKey() },
      }),

    /** Lista los comprobantes emitidos (del más reciente al más antiguo). */
    list: (query: ListQuery = {}, options?: CompanyOptions): Promise<SunatResponse> =>
      this.http.request('GET', '/sunat/documents', { query: { ...query }, headers: this.company(options) }),

    /** Estado de un comprobante con sus enlaces (si quedó PENDIENTE, vuelve a consultarle a SUNAT). */
    status: (ref: DocumentRef, options?: CompanyOptions): Promise<SunatResponse> =>
      this.http.request('POST', '/sunat/status', { body: ref, headers: this.company(options) }),

    /** Comunica la baja de una factura o de su nota (una boleta se anula con resumen diario, solo). */
    void: (input: { motivo: string; documento_afectado: DocumentRef }, options?: CompanyOptions): Promise<SunatResponse> =>
      this.http.request('POST', '/sunat/voided', { body: input, headers: this.company(options), retry: false }),

    /** Resumen diario de boletas: anularlas o informarlas en bloque. */
    dailySummary: (input: Record<string, unknown>, options?: CompanyOptions): Promise<SunatResponse> =>
      this.http.request('POST', '/sunat/daily-summary', { body: input, headers: this.company(options), retry: false }),
  };

  /** Guías de remisión electrónicas (remitente o transportista). */
  readonly dispatches = {
    create: (input: Record<string, unknown>, options?: CompanyOptions): Promise<SunatResponse> =>
      this.http.request('POST', '/sunat/dispatches', { body: input, headers: this.company(options), retry: false }),
  };

  /** Validez de un comprobante de cualquier emisor (consulta integrada oficial de SUNAT). */
  validity(
    input: { documento: string; ruc_emisor: string; serie: string; numero: number; fecha_de_emision: string; total: string | number },
    options?: CompanyOptions,
  ): Promise<SunatResponse> {
    return this.http.request('POST', '/sunat/cpe/validity', { body: input, headers: this.company(options) });
  }

  /** SIRE: reportes de compras (RCE) y ventas (RVIE). */
  readonly sire = {
    purchases: (query: SireQuery = {}, options?: CompanyOptions): Promise<SunatResponse> =>
      this.http.request('GET', '/sunat/sire/rce', { query: { ...query }, headers: this.company(options) }),
    sales: (query: SireQuery = {}, options?: CompanyOptions): Promise<SunatResponse> =>
      this.http.request('GET', '/sunat/sire/rvie', { query: { ...query }, headers: this.company(options) }),
  };

  /** Empresas emisoras de tu cuenta. */
  readonly companies = {
    list: (): Promise<SunatResponse> => this.http.request('GET', '/sunat/companies'),
    get: (ruc: string): Promise<SunatResponse> => this.http.request('GET', `/sunat/companies/${encodeURIComponent(ruc)}`),
    /** Registra una empresa o cambia sus datos (lo que no mandas no cambia). Las credenciales se guardan cifradas. */
    save: (input: Record<string, unknown>): Promise<SunatResponse> =>
      this.http.request('POST', '/sunat/companies', { body: input, retry: false }),
    delete: (ruc: string): Promise<SunatResponse<undefined>> =>
      this.http.request('DELETE', `/sunat/companies/${encodeURIComponent(ruc)}`),
  };
}

export default Sunat;

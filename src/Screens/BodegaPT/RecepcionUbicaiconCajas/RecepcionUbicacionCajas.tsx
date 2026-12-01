import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import { ExternalLink, PackageCheck, RefreshCw } from 'lucide-react'
import { WmSApi } from '../../../api/WMSapi'
import { RecepcionUbicacionCajasInterface, RecepcionUbicacionFiltro, ResumenCajasUnidadesTP } from '../../../interfaces/BodegaPT/RecepcionUbicacioncajas/RecepcionUbicacionCajasInterface'
import { HeaderGenerico, TablaGenerica, ColumnConfig } from '../../../Components'
import { IcoDownload, IcoX, Spinner } from '../../../Components/icons'
// @ts-ignore
import '../../../Styles/TemplateGenericoScreen.css'
// @ts-ignore
import './RecepcionUbicacionCajas.css'

// Ya no hay "Sincronizar": cada caja DENIM se agrega al reporte en el momento del escaneo
// (SP_GetBoxesReceived -> SP_RefreshBoxReceived), igual que TP y MB.

// Respuesta de api/WMS/RecepcionUbicacionCajasResumen (tallas ordenadas por unidades, de mayor a menor)
interface ResumenRecepcion { cajas: number, unidades: number, tallas: ResumenCajasUnidadesTP[] }

const FILAS_POR_PAGINA = 50
const URL_DESPACHO_MB = 'http://10.100.2.17:8090/'

type Tipo = 'DENIM' | 'TP' | 'MB'
const TIPOS: { valor: Tipo, etiqueta: string, desc: string }[] = [
    { valor: 'DENIM', etiqueta: 'DENIM', desc: 'Cajas de planta (REINTEGRADO) y cajas IM de inventario recibidas en bodega.' },
    { valor: 'TP', etiqueta: 'TP', desc: 'Cajas de tejido de punto recibidas en bodega.' },
    { valor: 'MB', etiqueta: 'MB', desc: 'Cajas Mott & Bow recibidas en bodega.' },
]

type CampoFiltro = 'orden' | 'caja' | 'lote' | 'articulo' | 'talla' | 'color' | 'ubicacion'
type Filtros = Record<CampoFiltro, string>
const FILTROS_VACIOS: Filtros = { orden: '', caja: '', lote: '', articulo: '', talla: '', color: '', ubicacion: '' }
const CAMPOS: { key: CampoFiltro, label: string, placeholder: string }[] = [
    { key: 'orden', label: 'Orden', placeholder: 'OP-…' },
    { key: 'caja', label: 'Caja', placeholder: 'Número exacto' },
    { key: 'lote', label: 'Lote', placeholder: 'Lote' },
    { key: 'articulo', label: 'Artículo', placeholder: 'Artículo' },
    { key: 'color', label: 'Color', placeholder: 'Color' },
    { key: 'talla', label: 'Talla', placeholder: 'Exacta' },
    { key: 'ubicacion', label: 'Ubicación', placeholder: 'Rack, estantería…' },
]

const numero = (v: number | string) => Number(v ?? 0).toLocaleString('es-HN')
const fechaHora = (v: Date | string) => {
    if (!v) return ''
    const d = new Date(v)
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' })
}

const RecepcionUbicacionCajas = () => {
    const [tipo, setTipo] = useState<Tipo>('DENIM')
    const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS)
    const [data, setData] = useState<RecepcionUbicacionCajasInterface[]>([])
    const [resumen, setResumen] = useState<ResumenRecepcion | null>(null)
    const [verTallas, setVerTallas] = useState(false)
    const [paginaActual, setPaginaActual] = useState(1)
    const [totalPaginas, setTotalPaginas] = useState(1)
    const [cargando, setCargando] = useState(false)
    const [consultado, setConsultado] = useState(false)
    const [descargando, setDescargando] = useState(false)
    const [mensaje, setMensaje] = useState<string | null>(null)
    const consultaActual = useRef(0)

    const setFiltro = (key: CampoFiltro, valor: string) => setFiltros(f => ({ ...f, [key]: valor }))

    const armarFiltro = (pagina: number, size: number): RecepcionUbicacionFiltro =>
        ({ ...filtros, page: pagina - 1, size, tipo })

    // conResumen: las tarjetas solo se recalculan al cambiar tipo o filtros, no al cambiar de página
    const getData = async (pagina: number, conResumen: boolean) => {
        const consulta = ++consultaActual.current
        setCargando(true)
        setMensaje(null)
        try {
            const filtro = armarFiltro(pagina, FILAS_POR_PAGINA)
            const [resp, res] = await Promise.all([
                WmSApi.post<RecepcionUbicacionCajasInterface[]>('RecepcionUbicacionCajas', filtro),
                conResumen
                    // si el resumen falla (p. ej. API sin actualizar) la lista igual se muestra
                    ? WmSApi.post<ResumenRecepcion>('RecepcionUbicacionCajasResumen', filtro).then(r => r.data).catch(() => null)
                    : Promise.resolve(undefined),
            ])
            if (consulta !== consultaActual.current) return
            setData(resp.data)
            if (res !== undefined) setResumen(res)
            // El SP devuelve "paginas" = registros / tamaño (sin redondear hacia arriba)
            setTotalPaginas(resp.data.length > 0 ? (resp.data[0].paginas ?? 0) + 1 : 1)
            setPaginaActual(pagina)
            setConsultado(true)
        } catch (err) {
            if (consulta !== consultaActual.current) return
            console.log(err)
            setMensaje('Error al consultar las cajas.')
        }
        setCargando(false)
    }

    // Sin botón Consultar: se actualiza sola al cambiar el tipo o los filtros (con espera mientras se escribe)
    const primeraCarga = useRef(true)
    useEffect(() => {
        const espera = primeraCarga.current ? 0 : 400
        primeraCarga.current = false
        const t = setTimeout(() => getData(1, true), espera)
        return () => clearTimeout(t)
    }, [filtros, tipo]) // eslint-disable-line react-hooks/exhaustive-deps

    const exportar = async () => {
        setDescargando(true)
        try {
            const resp = await WmSApi.post<RecepcionUbicacionCajasInterface[]>('RecepcionUbicacionCajas', armarFiltro(1, 200000))
            const filas = resp.data.map(f => ({
                'Orden': f.op,
                'Caja': f.numeroDeCaja,
                'Lote': f.lote,
                'Artículo': f.articulo,
                'Color': f.color,
                'Talla': f.talla,
                'Cantidad': Number(f.cantidadEnCaja),
                'Ubicación': f.ubicacion,
                'Fecha de envío': fechaHora(f.fechaDeEnvio),
                'Fecha de recepción': fechaHora(f.fechaDeRecepcion),
            }))
            const wb = XLSX.utils.book_new()
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Recepción')
            const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
            saveAs(new Blob([buffer], { type: 'application/octet-stream' }), `Recepcion Cajas ${tipo} ${new Date().toISOString().slice(0, 10)}.xlsx`)
        } catch (err) {
            console.log(err)
            setMensaje('No se pudo exportar.')
        }
        setDescargando(false)
    }

    const hayFiltros = Object.values(filtros).some(v => v !== '')
    const tallas = resumen?.tallas ?? []
    const maxUnidadesTalla = Math.max(1, ...tallas.map(t => t.unidades))
    const cfgTipo = TIPOS.find(t => t.valor === tipo)!

    const columnas: ColumnConfig<RecepcionUbicacionCajasInterface>[] = useMemo(() => [
        { header: 'Orden', render: f => <><span className="gen-td-id">{f.op}</span><span className="ru-sub">Caja #{f.numeroDeCaja}</span></> },
        { header: 'Lote', accessor: 'lote' },
        { header: 'Artículo', accessor: 'articulo' },
        { header: 'Color', accessor: 'color' },
        { header: 'Talla', accessor: 'talla' },
        { header: 'Cantidad', align: 'right', render: f => numero(f.cantidadEnCaja) },
        { header: 'Ubicación', render: f => <span className="ru-ubicacion">{f.ubicacion}</span> },
        { header: 'Envío', render: f => <span className="ru-nowrap">{fechaHora(f.fechaDeEnvio)}</span> },
        { header: 'Recepción', render: f => <span className="ru-nowrap">{fechaHora(f.fechaDeRecepcion)}</span> },
    ], [])

    const estadoHeader = cargando ? 'consultando' : data.length > 0 ? 'datos' : consultado ? 'vacio' : undefined

    return (
        <div className="gen-page-root">
            <div className="gen-container">
                <HeaderGenerico
                    titulo="Recepción Ubicación Cajas"
                    subtitulo="Cajas recibidas en bodega y su ubicación. Las cajas aparecen en cuanto se escanean."
                    icono={<PackageCheck size={20} />}
                    estado={estadoHeader}
                />

                {mensaje && (
                    <div className="ru-alerta">
                        <span>{mensaje}</span>
                        <button onClick={() => setMensaje(null)} aria-label="Cerrar"><IcoX /></button>
                    </div>
                )}

                <div className="ru-tipo-fila">
                    <div className="ru-segmentado" role="tablist" aria-label="Tipo de producto">
                        {TIPOS.map(t => (
                            <button key={t.valor} type="button" role="tab" aria-selected={tipo === t.valor}
                                className={tipo === t.valor ? 'ru-segmentado--activo' : ''}
                                onClick={() => setTipo(t.valor)}>
                                {t.etiqueta}
                            </button>
                        ))}
                    </div>
                    <span className="ru-nota">{cfgTipo.desc}</span>
                </div>

                <section className="gen-upload-card-header">
                    <form className="ru-filtros" onSubmit={e => e.preventDefault()}>
                        {CAMPOS.map(c => (
                            <div className="gen-filtro-grupo" key={c.key}>
                                <label htmlFor={`ru-${c.key}`}>{c.label}</label>
                                <input id={`ru-${c.key}`} value={filtros[c.key]} placeholder={c.placeholder}
                                    onChange={e => setFiltro(c.key, e.target.value)} />
                            </div>
                        ))}
                        <button type="button" className="gen-btn-limpiar" onClick={() => setFiltros(FILTROS_VACIOS)} disabled={!hayFiltros}>
                            Limpiar filtros
                        </button>
                        <div className="ru-acciones">
                            <button type="button" className="gen-btn-outline" onClick={exportar} disabled={descargando || data.length === 0}
                                title="Descarga todas las cajas que cumplen los filtros">
                                {descargando ? <Spinner size={15} /> : <IcoDownload />}
                                <span>{descargando ? 'Exportando…' : 'Exportar'}</span>
                            </button>
                            {tipo === 'MB' && (
                                <a className="gen-btn-outline" href={URL_DESPACHO_MB} target="_blank" rel="noreferrer">
                                    <ExternalLink size={15} />
                                    <span>Despacho MB</span>
                                </a>
                            )}
                            <button type="button" className="gen-btn-outline ru-btn-icono" onClick={() => getData(paginaActual, true)}
                                disabled={cargando} title="Volver a cargar (cajas recién escaneadas)" aria-label="Volver a cargar">
                                {cargando ? <Spinner size={15} /> : <RefreshCw size={15} />}
                            </button>
                        </div>
                    </form>
                </section>

                {resumen && (
                    <>
                        <div className="ru-kpis">
                            <div className="ru-kpi">
                                <span className="ru-kpi__label">Cajas</span>
                                <span className="ru-kpi__valor">{numero(resumen.cajas)}</span>
                                <span className="ru-kpi__nota">{tipo} · según los filtros</span>
                            </div>
                            <div className="ru-kpi">
                                <span className="ru-kpi__label">Unidades</span>
                                <span className="ru-kpi__valor">{numero(resumen.unidades)}</span>
                                <span className="ru-kpi__nota">{tipo} · según los filtros</span>
                            </div>
                            <button type="button" className={`ru-kpi ru-kpi--boton ${verTallas ? 'ru-kpi--activo' : ''}`}
                                onClick={() => setVerTallas(v => !v)} disabled={tallas.length === 0} aria-expanded={verTallas}>
                                <span className="ru-kpi__label">Tallas</span>
                                <span className="ru-kpi__valor">{numero(tallas.length)}</span>
                                <span className="ru-kpi__nota">
                                    {tallas.length > 0 ? <>Más unidades: <strong>{tallas[0].talla}</strong> · {verTallas ? 'ocultar detalle ▴' : 'ver detalle ▾'}</> : 'sin datos'}
                                </span>
                            </button>
                        </div>

                        {verTallas && tallas.length > 0 && (
                            <section className="ru-tallas-panel" aria-label="Unidades por talla">
                                <div className="ru-tallas-encabezado">
                                    <span>Unidades por talla</span>
                                    <span className="ru-nota">Ordenado de mayor a menor · {numero(tallas.length)} tallas</span>
                                </div>
                                <div className="ru-tallas-grid">
                                    {tallas.map(t => (
                                        <div className="ru-talla-fila" key={t.talla}>
                                            <span className="ru-talla-nombre" title={t.talla}>{t.talla}</span>
                                            <span className="ru-talla-barra">
                                                <span style={{ width: `${Math.max(2, (t.unidades / maxUnidadesTalla) * 100)}%` }} />
                                            </span>
                                            <span className="ru-talla-valor">{numero(t.unidades)} <small>u</small></span>
                                            <span className="ru-talla-cajas">{numero(t.cajas)} <small>cj</small></span>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}
                    </>
                )}

                <TablaGenerica
                    columns={columnas}
                    data={data}
                    keyExtractor={(f, i) => `${f.op}|${f.numeroDeCaja}|${f.talla}|${i}`}
                    paginaActual={paginaActual}
                    totalPaginas={totalPaginas}
                    onPaginaChange={p => getData(p, false)}
                    emptyMessage={cargando ? 'Consultando…' : 'No hay cajas para estos filtros.'}
                />
            </div>
        </div>
    )
}

export default RecepcionUbicacionCajas

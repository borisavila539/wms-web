import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Route, Search } from 'lucide-react'
import { WmSApi } from '../../../api/WMSapi'
import { TrackingPedidosFiltroInterface, TrackingPedidosInterface } from '../../../interfaces/Despachos/TrackingPedidos/TrackingPedidosInterface'
import { HeaderGenerico, TablaGenerica, ColumnConfig } from '../../../Components'
import { IcoX, Spinner } from '../../../Components/icons'
// @ts-ignore
import '../../../Styles/TemplateGenericoScreen.css'
// @ts-ignore
import './TrackingPedidos.css'

const FILAS_POR_PAGINA = 50

type CampoFiltro = Exclude<keyof TrackingPedidosFiltroInterface, 'page' | 'size'>
type Filtros = Record<CampoFiltro, string>
const FILTROS_VACIOS: Filtros = { cuentaCliente: '', pedido: '', listaEmpaque: '', albaran: '', factura: '' }
const CAMPOS: { key: CampoFiltro, label: string, placeholder: string }[] = [
    { key: 'cuentaCliente', label: 'Cuenta cliente', placeholder: 'IMHN-…' },
    { key: 'pedido', label: 'Pedido', placeholder: 'PV-…' },
    { key: 'listaEmpaque', label: 'Lista empaque', placeholder: 'PIC-…' },
    { key: 'albaran', label: 'Albarán', placeholder: 'AL-…' },
    { key: 'factura', label: 'Factura', placeholder: 'Número' },
]

// AX guarda 1900-01-01 cuando la etapa todavía no ocurre
const fecha = (v: Date | string) => {
    if (!v) return null
    const d = new Date(v)
    if (isNaN(d.getTime()) || d.getFullYear() <= 1900) return null
    return d.toLocaleDateString('es-HN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
const Fecha = ({ v }: { v: Date | string }) => {
    const f = fecha(v)
    return f ? <span className="tp-nowrap">{f}</span> : <span className="tp-vacio">—</span>
}
const Doc = ({ valor, fechaDoc, etiqueta }: { valor: string, fechaDoc?: Date | string, etiqueta?: string }) => {
    if (!valor) return <span className="tp-vacio">—</span>
    const f = fechaDoc ? fecha(fechaDoc) : null
    return <><span className="tp-doc">{valor}</span>{f && <span className="tp-sub">{etiqueta ? `${etiqueta} ` : ''}{f}</span>}</>
}

const claseEstado = (estado: string) => {
    const e = (estado ?? '').toLowerCase()
    if (e.includes('factur') || e.includes('entreg')) return 'tp-badge--ok'
    if (e.includes('cancel') || e.includes('anul')) return 'tp-badge--error'
    if (e.includes('abierto') || e.includes('pend') || e.includes('orden')) return 'tp-badge--pendiente'
    return 'tp-badge--neutro'
}

const numero = (v: number) => (v ?? 0).toLocaleString('es-HN')

const TrackingPedidosScreen = () => {
    const [data, setData] = useState<TrackingPedidosInterface[]>([])
    const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS)
    // La paginación usa los filtros de la última búsqueda, no lo que esté escrito sin buscar
    const [filtrosAplicados, setFiltrosAplicados] = useState<Filtros>(FILTROS_VACIOS)
    const [paginaActual, setPaginaActual] = useState(1)
    const [totalPaginas, setTotalPaginas] = useState(1)
    const [totalRegistros, setTotalRegistros] = useState(0)
    const [cargando, setCargando] = useState(false)
    const [consultado, setConsultado] = useState(false)
    const [mensaje, setMensaje] = useState<string | null>(null)
    const consultaActual = useRef(0)

    const setFiltro = (key: CampoFiltro, valor: string) => setFiltros(f => ({ ...f, [key]: valor }))

    const getData = async (pagina: number, f: Filtros) => {
        const consulta = ++consultaActual.current
        setCargando(true)
        setMensaje(null)
        try {
            const filtro: TrackingPedidosFiltroInterface = { ...f, page: pagina - 1, size: FILAS_POR_PAGINA }
            const resp = await WmSApi.post<TrackingPedidosInterface[]>('TrackingPedidos', filtro)
            if (consulta !== consultaActual.current) return
            setData(resp.data)
            // Ojo: en IM_WMS_ObtenerDetalleTrackingPedidos "paginas" es el TOTAL de registros (count(*)),
            // no el número de páginas; las páginas se calculan aquí.
            const total = resp.data[0]?.paginas ?? 0
            setTotalRegistros(total)
            setTotalPaginas(Math.max(1, Math.ceil(total / FILAS_POR_PAGINA)))
            setPaginaActual(pagina)
            setConsultado(true)
        } catch (err) {
            if (consulta !== consultaActual.current) return
            console.log(err)
            setMensaje('Error al cargar los pedidos.')
        }
        setCargando(false)
    }

    // Carga inicial, como antes
    useEffect(() => { getData(1, FILTROS_VACIOS) }, []) // eslint-disable-line react-hooks/exhaustive-deps

    const buscar = () => {
        setFiltrosAplicados(filtros)
        getData(1, filtros)
    }
    const limpiar = () => {
        setFiltros(FILTROS_VACIOS)
        setFiltrosAplicados(FILTROS_VACIOS)
        getData(1, FILTROS_VACIOS)
    }
    const hayFiltros = Object.values(filtros).some(v => v !== '') || Object.values(filtrosAplicados).some(v => v !== '')

    const columnas: ColumnConfig<TrackingPedidosInterface>[] = useMemo(() => [
        { header: 'Cliente', render: f => <>{f.nombreCliente}<span className="tp-sub">{f.cuentaCliente}</span></> },
        { header: 'Pedido venta', render: f => <><span className="gen-td-id">{f.pedidoVenta}</span>{fecha(f.fechaIngresoPedido) && <span className="tp-sub">Ingreso {fecha(f.fechaIngresoPedido)}</span>}</> },
        { header: 'Estado', render: f => f.estadoPedido ? <span className={`tp-badge ${claseEstado(f.estadoPedido)}`}>{f.estadoPedido}</span> : <span className="tp-vacio">—</span> },
        {
            header: 'Lista empaque',
            render: f => <><Doc valor={f.listaEmpaque} fechaDoc={f.fechaGeneracionListaEmpaque} etiqueta="Generada" />
                {f.listaEmpaque && fecha(f.fechaListaEmpaqueCompletada) && <span className="tp-sub">Completada {fecha(f.fechaListaEmpaqueCompletada)}</span>}</>
        },
        { header: 'Albarán', render: f => <Doc valor={f.albaran} fechaDoc={f.fechaAlbaran} /> },
        { header: 'Factura', render: f => <Doc valor={f.factura} fechaDoc={f.fechaFactura} /> },
        { header: 'Recepción CD', render: f => <Fecha v={f.fechaRececpcionCD} /> },
        { header: 'Despacho', render: f => <Fecha v={f.fechaDespacho} /> },
        { header: 'Ubicación', render: f => f.ubicacion ? <span className="tp-ubicacion">{f.ubicacion}</span> : <span className="tp-vacio">—</span> },
        { header: 'Cajas', align: 'right', render: f => numero(f.cajas) },
        { header: 'Cantidad', align: 'right', render: f => numero(f.qty) },
    ], [])

    const estadoHeader = cargando ? 'consultando' : data.length > 0 ? 'datos' : consultado ? 'vacio' : undefined

    return (
        <div className="gen-page-root">
            <div className="gen-container">
                <HeaderGenerico
                    titulo="Tracking de Pedidos"
                    subtitulo="Seguimiento de cada pedido: lista de empaque, albarán, factura, recepción en CD y despacho."
                    icono={<Route size={20} />}
                    estado={estadoHeader}
                />

                {mensaje && (
                    <div className="tp-alerta">
                        <span>{mensaje}</span>
                        <button onClick={() => setMensaje(null)} aria-label="Cerrar"><IcoX /></button>
                    </div>
                )}

                <section className="gen-upload-card-header">
                    <form className="tp-filtros" onSubmit={e => { e.preventDefault(); buscar() }}>
                        {CAMPOS.map(c => (
                            <div className="gen-filtro-grupo" key={c.key}>
                                <label htmlFor={`tp-${c.key}`}>{c.label}</label>
                                <input id={`tp-${c.key}`} value={filtros[c.key]} placeholder={c.placeholder}
                                    onChange={e => setFiltro(c.key, e.target.value)} />
                            </div>
                        ))}
                        <button type="submit" className="gen-btn-submit" disabled={cargando}>
                            {cargando ? <Spinner size={15} /> : <Search size={15} />}
                            <span>{cargando ? 'Buscando…' : 'Buscar'}</span>
                        </button>
                        <button type="button" className="gen-btn-limpiar" onClick={limpiar} disabled={!hayFiltros || cargando}>
                            Limpiar filtros
                        </button>
                    </form>
                </section>

                <TablaGenerica
                    columns={columnas}
                    data={data}
                    keyExtractor={(f, i) => `${f.pedidoVenta}|${f.listaEmpaque}|${f.factura}|${i}`}
                    paginaActual={paginaActual}
                    totalPaginas={totalPaginas}
                    totalRegistros={totalRegistros}
                    onPaginaChange={p => getData(p, filtrosAplicados)}
                    emptyMessage={cargando ? 'Consultando…' : 'No hay pedidos para estos filtros.'}
                />
            </div>
        </div>
    )
}

export default TrackingPedidosScreen

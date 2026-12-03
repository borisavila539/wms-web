import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import { FileSpreadsheet, RefreshCw, Truck } from 'lucide-react'
import { WmSApi } from '../../../api/WMSapi'
import { DeclaracionEnvioFiltro, DeclaracionEnvioninterface } from '../../../interfaces/Despachos/DeclaracionEnvio/DeclaracionEnvioInterface'
import { HeaderGenerico, TablaGenerica, ColumnConfig } from '../../../Components'
import { IcoDownload, IcoX, Spinner } from '../../../Components/icons'
// @ts-ignore
import '../../../Styles/TemplateGenericoScreen.css'
// @ts-ignore
import './DeclaracionEnvio.css'

// Ya no hay "Sincronizar": cada caja se agrega al reporte en el momento del escaneo
// (SP_GetBoxesReserved -> SP_RefreshBoxReserved). Albarán/Factura los completa el job periódico.

const FILAS_POR_PAGINA = 50
const PAISES = ['Honduras', 'Guatemala', 'El Salvador', 'CostaRica']

type CampoFiltro = Exclude<keyof DeclaracionEnvioFiltro, 'page' | 'size'>
type Filtros = Record<CampoFiltro, string>
interface UbicacionDia { ubicacion: string, cajas: number, unidades: number }

const FILTROS_VACIOS: Filtros = {
    caja: '', pais: '', cuentaCliente: '', nombreCliente: '', pedidoVenta: '',
    listaEmpaque: '', albaran: '', ubicacion: '', factura: '', fecha: '',
}

// Filtros de texto adicionales (búsqueda parcial)
const CAMPOS_TEXTO: { key: CampoFiltro, label: string, placeholder: string }[] = [
    { key: 'caja', label: 'Caja', placeholder: 'IM26B…' },
    { key: 'nombreCliente', label: 'Cliente', placeholder: 'Nombre del cliente' },
    { key: 'cuentaCliente', label: 'Cuenta cliente', placeholder: 'IMHN-…' },
    { key: 'pedidoVenta', label: 'Pedido venta', placeholder: 'PV-…' },
    { key: 'listaEmpaque', label: 'Lista empaque', placeholder: 'PIC-…' },
    { key: 'albaran', label: 'Albarán', placeholder: 'AL-…' },
    { key: 'factura', label: 'Factura', placeholder: 'Número' },
]

const numero = (v: number) => (v ?? 0).toLocaleString('es-HN')

const fechaHora = (v: Date | string) => {
    if (!v) return ''
    const d = new Date(v)
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' })
}

// La dirección de AX viene en varias líneas y con comas sobrantes
const limpiarDireccion = (v: string) =>
    (v ?? '').split(/\r?\n/).map(p => p.trim().replace(/^,+|,+$/g, '').trim()).filter(Boolean).join(', ')

const DeclaracionEnvio = () => {
    const [data, setData] = useState<DeclaracionEnvioninterface[]>([])
    const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS)
    const [paginaActual, setPaginaActual] = useState(1)
    const [cargando, setCargando] = useState(false)
    const [consultado, setConsultado] = useState(false)
    const [descargando, setDescargando] = useState(false)
    const [exportando, setExportando] = useState(false)
    const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info', texto: string } | null>(null)
    const [ubicacionesDia, setUbicacionesDia] = useState<UbicacionDia[]>([])
    const [errorUbicaciones, setErrorUbicaciones] = useState(false)
    const consultaActual = useRef(0)

    const setFiltro = (key: CampoFiltro, valor: string) => setFiltros(f => ({ ...f, [key]: valor }))

    const getData = async (pagina: number) => {
        const consulta = ++consultaActual.current
        setCargando(true)
        try {
            const filtro: DeclaracionEnvioFiltro = { ...filtros, page: pagina - 1, size: FILAS_POR_PAGINA }
            const resp = await WmSApi.post<DeclaracionEnvioninterface[]>('DeclaracionEnvio', filtro)
            if (consulta !== consultaActual.current) return
            setData(resp.data)
            setPaginaActual(pagina)
            setConsultado(true)
        } catch (err) {
            if (consulta !== consultaActual.current) return
            console.log(err)
            setMensaje({ tipo: 'error', texto: 'Error al consultar las cajas.' })
        }
        setCargando(false)
    }

    // Sin botón Consultar: la tabla y las tarjetas se actualizan solas al cambiar cualquier filtro.
    // Se espera a que el usuario deje de escribir (debounce) y se consulta al servidor, porque la
    // tabla trae solo una página de 50 cajas (filtrar en el navegador buscaría solo en esa página).
    const primeraCarga = useRef(true)
    useEffect(() => {
        const espera = primeraCarga.current ? 0 : 400
        primeraCarga.current = false
        const t = setTimeout(() => getData(1), espera)
        return () => clearTimeout(t)
    }, [filtros]) // eslint-disable-line react-hooks/exhaustive-deps

    // Ubicaciones con cajas para el país y la fecha elegidos (sugerencias + validación del Excel)
    useEffect(() => {
        let vigente = true
        setUbicacionesDia([])
        setErrorUbicaciones(false)
        if (!filtros.pais || !filtros.fecha) return
        WmSApi.get<UbicacionDia[]>('DeclaracionEnvioUbicaciones', { params: { pais: filtros.pais, fecha: filtros.fecha } })
            .then(r => { if (vigente) setUbicacionesDia(r.data) })
            .catch(err => {
                // p. ej. la API publicada todavía no tiene el endpoint (404): no confundirlo con "sin cajas"
                console.log(err)
                if (vigente) setErrorUbicaciones(true)
            })
        return () => { vigente = false }
    }, [filtros.pais, filtros.fecha])

    // La declaración es un camión: país, fecha y una ubicación exacta de la lista
    const ubicacionExacta = ubicacionesDia.find(u => u.ubicacion === filtros.ubicacion)
    const faltaParaDeclaracion = !filtros.pais ? 'Elija el país'
        : !filtros.fecha ? 'Elija la fecha'
        : errorUbicaciones ? 'No se pudieron cargar las ubicaciones (revise la conexión con la API)'
        : !ubicacionExacta ? (ubicacionesDia.length === 0 ? 'No hay cajas en esa fecha' : 'Elija una ubicación de la lista')
        : ''

    const generarDeclaracion = async () => {
        if (faltaParaDeclaracion) return
        setDescargando(true)
        setMensaje(null)
        try {
            const resp = await WmSApi.get('DeclaracionEnvioReporte', {
                params: { pais: filtros.pais, ubicacion: filtros.ubicacion, fecha: filtros.fecha },
                responseType: 'blob'
            })
            const url = window.URL.createObjectURL(new Blob([resp.data]))
            const link = document.createElement('a')
            link.href = url
            link.setAttribute('download', `Declaracion Envio ${filtros.pais} ${filtros.ubicacion} ${filtros.fecha}.xlsx`.replace(/[\\/:*?"<>|]/g, '-'))
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            window.URL.revokeObjectURL(url)
        } catch (err: any) {
            setMensaje({
                tipo: 'error',
                texto: err?.response?.status === 404
                    ? 'No hay cajas para ese país, ubicación y fecha.'
                    : 'No se pudo generar la declaración de envío.'
            })
        }
        setDescargando(false)
    }

    // Exportar: todas las cajas que cumplen los filtros en pantalla (no solo la página visible),
    // igual que en Recepción de cajas.
    const exportar = async () => {
        setExportando(true)
        setMensaje(null)
        try {
            const filtro: DeclaracionEnvioFiltro = { ...filtros, page: 0, size: 200000 }
            const resp = await WmSApi.post<DeclaracionEnvioninterface[]>('DeclaracionEnvio', filtro)
            const filas = resp.data.map(f => ({
                'Caja': f.caja,
                'Número de caja': f.numeroCaja,
                'País': f.pais,
                'Cuenta cliente': f.cuentaCliente,
                'Cliente': f.nombreCliente,
                'Dirección': limpiarDireccion(f.calle),
                'Ciudad': f.ciudad,
                'Departamento': f.departamento,
                'Pedido venta': f.pedidoVenta,
                'Lista empaque': f.listaEmpaque,
                'Albarán': f.albaran,
                'Factura': f.factura,
                'Unidades': Number(f.cantidad ?? 0),
                'Empacador': f.empacador,
                'Ubicación': f.ubicacion,
                'Fecha': fechaHora(f.fecha),
            }))
            const wb = XLSX.utils.book_new()
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Declaración')
            const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
            saveAs(new Blob([buffer], { type: 'application/octet-stream' }), `Declaracion Envio cajas ${new Date().toISOString().slice(0, 10)}.xlsx`)
        } catch (err) {
            console.log(err)
            setMensaje({ tipo: 'error', texto: 'No se pudo exportar.' })
        }
        setExportando(false)
    }

    const limpiar = () => setFiltros(FILTROS_VACIOS)
    const hayFiltros = Object.values(filtros).some(v => v !== '')

    const totalCajas = data[0]?.cajas ?? 0
    const totalUnidades = data[0]?.unidades ?? 0
    const totalPaginas = Math.max(1, Math.ceil(totalCajas / FILAS_POR_PAGINA))

    const columnas: ColumnConfig<DeclaracionEnvioninterface>[] = useMemo(() => [
        { header: 'Caja', render: f => <><span className="gen-td-id">{f.caja}</span><span className="de-sub">Caja #{f.numeroCaja}</span></> },
        { header: 'País', accessor: 'pais' },
        { header: 'Cliente', render: f => <>{f.nombreCliente}<span className="de-sub">{f.cuentaCliente}</span></> },
        {
            header: 'Dirección de la tienda',
            render: f => <div className="de-direccion">{limpiarDireccion(f.calle)}<span className="de-sub">{[f.ciudad, f.departamento].filter(Boolean).join(', ')}</span></div>
        },
        { header: 'Pedido venta', accessor: 'pedidoVenta' },
        { header: 'Lista empaque', accessor: 'listaEmpaque' },
        { header: 'Albarán', accessor: 'albaran' },
        { header: 'Factura', accessor: 'factura' },
        { header: 'Unidades', align: 'right', render: f => numero(f.cantidad) },
        { header: 'Empacador', accessor: 'empacador' },
        { header: 'Ubicación', accessor: 'ubicacion' },
        { header: 'Fecha', render: f => <span className="de-nowrap">{fechaHora(f.fecha)}</span> },
    ], [])

    const estadoHeader = cargando ? 'consultando' : data.length > 0 ? 'datos' : consultado ? 'vacio' : undefined

    return (
        <div className="gen-page-root">
            <div className="gen-container">
                <HeaderGenerico
                    titulo="Declaración de Envío"
                    subtitulo="Cajas escaneadas por ubicación. Elija país, fecha y una ubicación para generar la declaración en Excel."
                    icono={<Truck size={20} />}
                    estado={estadoHeader}
                />

                {mensaje && (
                    <div className={`de-alerta de-alerta--${mensaje.tipo}`}>
                        <span>{mensaje.texto}</span>
                        <button onClick={() => setMensaje(null)} aria-label="Cerrar"><IcoX /></button>
                    </div>
                )}

                <section className="gen-upload-card-header">
                    <form className="de-filtros" onSubmit={e => e.preventDefault()}>
                        <div className="de-filtros-fila">
                            <div className="gen-filtro-grupo">
                                <label htmlFor="de-pais">País</label>
                                <select id="de-pais" value={filtros.pais} onChange={e => setFiltro('pais', e.target.value)}>
                                    <option value="">Todos</option>
                                    {PAISES.map(p => <option key={p} value={p}>{p}</option>)}
                                </select>
                            </div>
                            <div className="gen-filtro-grupo">
                                <label htmlFor="de-fecha">Fecha</label>
                                <input id="de-fecha" type="date" value={filtros.fecha} onChange={e => setFiltro('fecha', e.target.value)} />
                            </div>
                            <div className="gen-filtro-grupo de-filtro-ubicacion">
                                <label htmlFor="de-ubicacion">Ubicación</label>
                                <input id="de-ubicacion" list="de-ubicaciones-dia" value={filtros.ubicacion}
                                    onChange={e => setFiltro('ubicacion', e.target.value)}
                                    placeholder={ubicacionesDia.length > 0 ? 'Escriba o elija de la lista' : 'Ej. Entregado Baem 1'} />
                                <datalist id="de-ubicaciones-dia">
                                    {ubicacionesDia.map(u => (
                                        <option key={u.ubicacion} value={u.ubicacion}>{`${u.cajas} cajas · ${numero(u.unidades)} uds`}</option>
                                    ))}
                                </datalist>
                            </div>
                            <button type="button" className="gen-btn-submit" onClick={generarDeclaracion}
                                disabled={descargando || !!faltaParaDeclaracion}
                                title={faltaParaDeclaracion || 'Excel editable con firmas de Seguridad, Transporte y Créditos'}>
                                {descargando ? <Spinner size={15} /> : <FileSpreadsheet size={15} />}
                                <span>{descargando ? 'Generando…' : 'Generar declaración'}</span>
                            </button>                            {/* Recarga con los mismos filtros (p. ej. para ver cajas recién escaneadas) */}
                            <button type="button" className="gen-btn-outline de-btn-icono" onClick={() => getData(paginaActual)}
                                disabled={cargando} title="Volver a cargar (cajas recién escaneadas)" aria-label="Volver a cargar">
                                {cargando ? <Spinner size={15} /> : <RefreshCw size={15} />}
                            </button>
                        </div>

                        <div className="de-filtros-fila">
                            {CAMPOS_TEXTO.map(c => (
                                <div className="gen-filtro-grupo" key={c.key}>
                                    <label htmlFor={`de-${c.key}`}>{c.label}</label>
                                    <input id={`de-${c.key}`} value={filtros[c.key]} placeholder={c.placeholder}
                                        onChange={e => setFiltro(c.key, e.target.value)} />
                                </div>
                            ))}
                            <button type="button" className="gen-btn-limpiar" onClick={limpiar} disabled={!hayFiltros}>
                                Limpiar filtros
                            </button>
                            <button type="button" className="gen-btn-outline" onClick={exportar} disabled={exportando || data.length === 0}
                                title="Descarga todas las cajas que cumplen los filtros">
                                {exportando ? <Spinner size={15} /> : <IcoDownload />}
                                <span>{exportando ? 'Exportando…' : 'Exportar'}</span>
                            </button>
                        </div>

                        <p className="de-nota">
                            {faltaParaDeclaracion
                                ? <>Para generar la declaración: <strong>{faltaParaDeclaracion.toLowerCase()}</strong>.</>
                                : <>Declaración lista: <strong>{filtros.ubicacion}</strong> · {ubicacionExacta?.cajas} cajas · {numero(ubicacionExacta?.unidades ?? 0)} unidades.</>}
                        </p>
                    </form>
                </section>

                <div className="de-kpis">
                    <div className="de-kpi">
                        <span className="de-kpi__label">Cajas</span>
                        <span className="de-kpi__valor">{numero(totalCajas)}</span>
                        <span className="de-kpi__nota">según los filtros</span>
                    </div>
                    <div className="de-kpi">
                        <span className="de-kpi__label">Unidades</span>
                        <span className="de-kpi__valor">{numero(totalUnidades)}</span>
                        <span className="de-kpi__nota">según los filtros</span>
                    </div>
                    {filtros.pais && filtros.fecha && (
                        <div className="de-kpi">
                            <span className="de-kpi__label">Ubicaciones del día</span>
                            <span className="de-kpi__valor">{numero(ubicacionesDia.length)}</span>
                            <span className="de-kpi__nota">{filtros.pais}</span>
                        </div>
                    )}
                </div>

                <TablaGenerica
                    columns={columnas}
                    data={data}
                    keyExtractor={(f, i) => `${f.caja}|${i}`}
                    paginaActual={paginaActual}
                    totalPaginas={totalPaginas}
                    totalRegistros={totalCajas}
                    onPaginaChange={p => getData(p)}
                    emptyMessage={cargando ? 'Consultando…' : 'No hay cajas para estos filtros.'}
                />
            </div>
        </div>
    )
}

export default DeclaracionEnvio

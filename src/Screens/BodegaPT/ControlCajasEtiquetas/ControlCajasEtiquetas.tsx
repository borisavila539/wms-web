import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import { Barcode, Search } from 'lucide-react'
import { WmSApi } from '../../../api/WMSapi'
import { ControlCajaEtiquetadoFiltro, ControlCajasEtiquetadoDetalleInterface } from '../../../interfaces/BodegaPT/ControlCajasFiltro/ControlCajasFiltro'
import { HeaderGenerico, TablaGenerica, ColumnConfig } from '../../../Components'
import { IcoDownload, IcoX, Spinner } from '../../../Components/icons'
// @ts-ignore
import '../../../Styles/TemplateGenericoScreen.css'
// @ts-ignore
import './ControlCajasEtiquetas.css'

const FILAS_POR_PAGINA = 50

type CampoFiltro = Exclude<keyof ControlCajaEtiquetadoFiltro, 'page' | 'size'>
type Filtros = Record<CampoFiltro, string>
const FILTROS_VACIOS: Filtros = { pedido: '', ruta: '', boxNum: '', lote: '', empleado: '', fecha: '' }
const CAMPOS: { key: Exclude<CampoFiltro, 'fecha'>, label: string, placeholder: string }[] = [
    { key: 'pedido', label: 'Pedido', placeholder: 'PV-…' },
    { key: 'ruta', label: 'Ruta', placeholder: 'PIC-…' },
    { key: 'boxNum', label: 'Código caja', placeholder: 'IM…' },
    { key: 'lote', label: 'Lote', placeholder: 'Lote' },
    { key: 'empleado', label: 'Empleado', placeholder: 'Nombre' },
]

const fechaHora = (v: Date | string) => {
    if (!v) return ''
    const d = new Date(v)
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' })
}
// El SP devuelve la duración como fecha 1900-01-01 hh:mm:ss: se toma solo la hora
const duracion = (v: Date | string) => String(v ?? '').slice(11, 19)
const numero = (v: number) => (v ?? 0).toLocaleString('es-HN')

const ControlCajasEtiquetas = () => {
    const [data, setData] = useState<ControlCajasEtiquetadoDetalleInterface[]>([])
    const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS)
    // Paginación y descarga usan los filtros de la última búsqueda
    const [aplicados, setAplicados] = useState<Filtros>(FILTROS_VACIOS)
    const [paginaActual, setPaginaActual] = useState(1)
    const [cargando, setCargando] = useState(false)
    const [consultado, setConsultado] = useState(false)
    const [descargando, setDescargando] = useState(false)
    const [mensaje, setMensaje] = useState<string | null>(null)
    const consultaActual = useRef(0)

    const setFiltro = (key: CampoFiltro, valor: string) => setFiltros(f => ({ ...f, [key]: valor }))

    const getData = async (pagina: number, f: Filtros) => {
        const consulta = ++consultaActual.current
        setCargando(true)
        setMensaje(null)
        try {
            const filtro: ControlCajaEtiquetadoFiltro = { ...f, page: pagina - 1, size: FILAS_POR_PAGINA }
            const resp = await WmSApi.post<ControlCajasEtiquetadoDetalleInterface[]>('ControlCajasEtiquetado', filtro)
            if (consulta !== consultaActual.current) return
            // El SP pagina por fecha de inicio pero su SELECT final no ordena: se ordena la página aquí
            setData([...resp.data].sort((a, b) => new Date(b.inicio).getTime() - new Date(a.inicio).getTime()))
            setPaginaActual(pagina)
            setConsultado(true)
        } catch (err) {
            if (consulta !== consultaActual.current) return
            console.log(err)
            setMensaje('Error al consultar el control de etiquetado.')
        }
        setCargando(false)
    }

    // Carga inicial, como antes
    useEffect(() => { getData(1, FILTROS_VACIOS) }, []) // eslint-disable-line react-hooks/exhaustive-deps

    const buscar = () => {
        setAplicados(filtros)
        getData(1, filtros)
    }
    const limpiar = () => {
        setFiltros(FILTROS_VACIOS)
        setAplicados(FILTROS_VACIOS)
        getData(1, FILTROS_VACIOS)
    }

    const descargar = async () => {
        setDescargando(true)
        try {
            const filtro: ControlCajaEtiquetadoFiltro = { ...aplicados, page: 0, size: 200000 }
            const datos = (await WmSApi.post<ControlCajasEtiquetadoDetalleInterface[]>('ControlCajasEtiquetado', filtro)).data
            const filas = datos.map(d => ({
                'Pedido': d.pedido,
                'Ruta': d.ruta,
                'Código caja': d.codigoCaja,
                'Número caja': d.numeroCaja,
                'Unidades': d.unidades,
                'Línea': d.bfplineid,
                'Temporada': d.temporada,
                'Inicio': fechaHora(d.inicio),
                'Fin': fechaHora(d.fin),
                'Tiempo': duracion(d.tiempo),
                'Empleado': d.empleado,
            }))
            const wb = XLSX.utils.book_new()
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Datos')
            const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
            saveAs(new Blob([buffer], { type: 'application/octet-stream' }), 'ControlCajasEtiquetas.xlsx')
        } catch (err) {
            console.log(err)
            setMensaje('No se pudo descargar el Excel.')
        }
        setDescargando(false)
    }

    const hayFiltros = Object.values(filtros).some(v => v !== '') || Object.values(aplicados).some(v => v !== '')
    // El SP no devuelve el total de registros (calcula "paginas" sobre la página ya recortada),
    // así que se permite avanzar mientras la página venga llena.
    const totalPaginas = paginaActual + (data.length === FILAS_POR_PAGINA ? 1 : 0)

    const columnas: ColumnConfig<ControlCajasEtiquetadoDetalleInterface>[] = useMemo(() => [
        { header: 'Pedido', render: d => <><span className="gen-td-id">{d.pedido}</span><span className="ce-sub">{d.ruta}</span></> },
        { header: 'Caja', render: d => <><span className="ce-fuerte">{d.codigoCaja}</span><span className="ce-sub">Caja #{d.numeroCaja}</span></> },
        { header: 'Unidades', align: 'right', render: d => numero(d.unidades) },
        { header: 'Línea', render: d => <span className="ce-badge">{d.bfplineid}</span> },
        { header: 'Temporada', accessor: 'temporada' },
        { header: 'Inicio', render: d => <span className="ce-nowrap">{fechaHora(d.inicio)}</span> },
        { header: 'Fin', render: d => <span className="ce-nowrap">{fechaHora(d.fin)}</span> },
        { header: 'Tiempo', align: 'right', render: d => <span className="ce-tiempo">{duracion(d.tiempo)}</span> },
        { header: 'Empleado', accessor: 'empleado' },
    ], [])

    const estadoHeader = cargando ? 'consultando' : data.length > 0 ? 'datos' : consultado ? 'vacio' : undefined

    return (
        <div className="gen-page-root">
            <div className="gen-container">
                <HeaderGenerico
                    titulo="Control Cajas Etiquetado"
                    subtitulo="Tiempo de etiquetado por caja: pedido, ruta, unidades, inicio, fin y empleado."
                    icono={<Barcode size={20} />}
                    estado={estadoHeader}
                />

                {mensaje && (
                    <div className="ce-alerta">
                        <span>{mensaje}</span>
                        <button onClick={() => setMensaje(null)} aria-label="Cerrar"><IcoX /></button>
                    </div>
                )}

                <section className="gen-upload-card-header">
                    <form className="ce-filtros" onSubmit={e => { e.preventDefault(); buscar() }}>
                        {CAMPOS.map(c => (
                            <div className="gen-filtro-grupo" key={c.key}>
                                <label htmlFor={`ce-${c.key}`}>{c.label}</label>
                                <input id={`ce-${c.key}`} value={filtros[c.key]} placeholder={c.placeholder}
                                    onChange={e => setFiltro(c.key, e.target.value)} />
                            </div>
                        ))}
                        <div className="gen-filtro-grupo">
                            <label htmlFor="ce-fecha">Fecha</label>
                            <input id="ce-fecha" type="date" value={filtros.fecha} onChange={e => setFiltro('fecha', e.target.value)} />
                        </div>
                        <button type="submit" className="gen-btn-submit" disabled={cargando}>
                            {cargando ? <Spinner size={15} /> : <Search size={15} />}
                            <span>{cargando ? 'Buscando…' : 'Buscar'}</span>
                        </button>
                        <button type="button" className="gen-btn-limpiar" onClick={limpiar} disabled={!hayFiltros || cargando}>
                            Limpiar filtros
                        </button>
                        <button type="button" className="gen-btn-outline ce-descargar" onClick={descargar} disabled={descargando || data.length === 0}
                            title="Descarga todas las cajas que cumplen los filtros">
                            {descargando ? <Spinner size={15} /> : <IcoDownload />}
                            <span>{descargando ? 'Descargando…' : 'Descargar'}</span>
                        </button>
                    </form>
                </section>

                <TablaGenerica
                    columns={columnas}
                    data={data}
                    keyExtractor={(d, i) => `${d.codigoCaja}|${d.inicio}|${i}`}
                    paginaActual={paginaActual}
                    totalPaginas={totalPaginas}
                    onPaginaChange={p => getData(p, aplicados)}
                    emptyMessage={cargando ? 'Consultando…' : 'No hay cajas para estos filtros.'}
                />
            </div>
        </div>
    )
}

export default ControlCajasEtiquetas

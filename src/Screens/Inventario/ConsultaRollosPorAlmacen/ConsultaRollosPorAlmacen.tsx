import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Package, Search } from "lucide-react"
import { InventarioRolloInterface } from "../../../interfaces/Inventario/ConsultaRollosPorAlmacen/InventarioRolloInterface"
import { WMSConsultaRolloApi } from "../../../api/WMSConsultaRolloApi"
import { HeaderGenerico } from "../../../Components"
import { IcoDownload, IcoX, Spinner } from "../../../Components/icons"
// TypeScript may not have declarations for CSS modules in this project.
// @ts-ignore
import "../../../Styles/TemplateGenericoScreen.css"
// @ts-ignore
import "./inventario-rollos.css"
// @ts-ignore
import "./ConsultaRollosPorAlmacen.css"

// Misma funcionalidad que antes (carga por almacén, filtro por columna en el navegador,
// columnas redimensionables, carga continua al hacer scroll, totales y exportación CSV);
// solo cambia el diseño al template de pantallas (gen-*).

const PAGE_SIZE = 100

type ColumnKey = keyof InventarioRolloInterface

interface ColumnDef {
  key: ColumnKey
  label: string
  numeric?: boolean
  defaultWidth: number
}

const COLUMNS: ColumnDef[] = [
  { key: "articulo", label: "Artículo", defaultWidth: 110 },
  { key: "nombreBusqueda", label: "Nombre", defaultWidth: 180 },
  { key: "color", label: "Color", defaultWidth: 90 },
  { key: "nombreColor", label: "Nombre color", defaultWidth: 150 },
  { key: "ancho", label: "Ancho", defaultWidth: 90 },
  { key: "numeroSerie", label: "N° serie", defaultWidth: 110 },
  { key: "proveedor", label: "Proveedor", defaultWidth: 110 },
  { key: "nombreProveedor", label: "Nombre proveedor", defaultWidth: 180 },
  { key: "lote", label: "Lote", defaultWidth: 100 },
  { key: "ubicacion", label: "Ubicación", defaultWidth: 110 },
  { key: "inventarioFisico", label: "Físico", numeric: true, defaultWidth: 100 },
  { key: "fisicoReservada", label: "Reservada", numeric: true, defaultWidth: 100 },
]

const numberFormatter = new Intl.NumberFormat("es-MX", {
  maximumFractionDigits: 4,
})

function formatValue(value: string | number, numeric?: boolean): string {
  if (numeric && typeof value === "number") return numberFormatter.format(value)
  return value === "" || value === null || value === undefined ? "—" : String(value)
}

export function ConsultaRollosPorAlmacen() {
  const [almacenInput, setAlmacenInput] = useState("21")
  const [almacenCargado, setAlmacenCargado] = useState<string | null>(null)
  const [data, setData] = useState<InventarioRolloInterface[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [filters, setFilters] = useState<Partial<Record<ColumnKey, string>>>({})
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const [columnWidths, setColumnWidths] = useState<Record<ColumnKey, number>>(() => {
    const initialWidths = {} as Record<ColumnKey, number>
    COLUMNS.forEach((col) => {
      initialWidths[col.key] = col.defaultWidth
    })
    return initialWidths
  })

  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const cargarInventario = useCallback(async () => {
    const almacen = almacenInput.trim()
    if (!almacen) {
      setError("Ingresa un número de almacén.")
      return
    }
    setLoading(true)
    setError(null)
    try {
      const result = await WMSConsultaRolloApi.get<InventarioRolloInterface[]>(
        `ConsultarInventarioRollosPorAlmacen/${almacen}`,
      )
      setData(Array.isArray(result.data) ? result.data : [])
      setAlmacenCargado(almacen)
      setFilters({})
      setVisibleCount(PAGE_SIZE)
      scrollRef.current?.scrollTo({ top: 0 })
    } catch (err) {
      setData([])
      setAlmacenCargado(null)
      setError(err instanceof Error ? err.message : "No se pudo cargar el inventario.")
    } finally {
      setLoading(false)
    }
  }, [almacenInput])

  const setFilter = useCallback((key: ColumnKey, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
    setVisibleCount(PAGE_SIZE)
  }, [])

  const clearFilters = useCallback(() => {
    setFilters({})
    setVisibleCount(PAGE_SIZE)
    scrollRef.current?.scrollTo({ top: 0 })
  }, [])

  const handleMouseDown = (key: ColumnKey, e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = columnWidths[key]

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX
      const newWidth = Math.max(50, startWidth + deltaX)
      setColumnWidths((prev) => ({
        ...prev,
        [key]: newWidth,
      }))
    }

    const handleMouseUp = () => {
      document.removeEventListener("mousemove", handleMouseMove)
      document.removeEventListener("mouseup", handleMouseUp)
    }

    document.addEventListener("mousemove", handleMouseMove)
    document.addEventListener("mouseup", handleMouseUp)
  }

  // Filtrado en cliente
  const filtered = useMemo(() => {
    const activeEntries = Object.entries(filters).filter(([, v]) => v && v.trim() !== "")
    if (activeEntries.length === 0) return data
    return data.filter((row) =>
      activeEntries.every(([key, value]) => {
        const cell = row[key as ColumnKey]
        return String(cell ?? "")
          .toLowerCase()
          .includes(value.trim().toLowerCase())
      }),
    )
  }, [data, filters])

  const visibleRows = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])
  const hasMore = visibleCount < filtered.length

  useEffect(() => {
    if (!hasMore) return
    const node = sentinelRef.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((c) => Math.min(c + PAGE_SIZE, filtered.length))
        }
      },
      { root: scrollRef.current, rootMargin: "300px" },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasMore, filtered.length])

  const activeFilterCount = Object.values(filters).filter((v) => v && v.trim() !== "").length

  const totalFisico = useMemo(
    () => filtered.reduce((acc, r) => acc + (r.inventarioFisico || 0), 0),
    [filtered],
  )
  const totalReservada = useMemo(
    () => filtered.reduce((acc, r) => acc + (r.fisicoReservada || 0), 0),
    [filtered],
  )

  // FUNCIÓN PARA EXPORTAR LOS RESULTADOS FILTRADOS A EXCEL (CSV UTF-8)
  const exportarExcel = () => {
    if (filtered.length === 0) return

    // 1. Cabeceras del CSV
    const headers = COLUMNS.map(col => col.label).join(";")

    // 2. Filas de datos
    const rows = filtered.map(row =>
      COLUMNS.map(col => {
        const cellValue = row[col.key];

        // Si el valor es nulo o indefinido ponemos cadena vacía
        if (cellValue === null || cellValue === undefined) return "";

        // Convertimos a string y escapamos las comillas dobles duplicándolas
        let stringValue = String(cellValue);

        // Reemplazamos saltos de línea para que no rompa las celdas de Excel
        stringValue = stringValue.replace(/\r?\n|\r/g, " ");

        // Si el valor contiene punto y coma, comillas o comas, lo envolvemos en comillas dobles
        if (stringValue.includes(";") || stringValue.includes('"') || stringValue.includes(",")) {
          stringValue = `"${stringValue.replace(/"/g, '""')}"`;
        }

        return stringValue;
      }).join(";")
    )

    // 3. Añadimos el BOM de UTF-8 (﻿) para que Excel reconozca eñes y acentos
    const csvContent = "﻿" + [headers, ...rows].join("\r\n")

    // 4. Crear el archivo Blob y disparar la descarga en el navegador
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.setAttribute("download", `Inventario_Rollos_Almacen_${almacenCargado || "Export"}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const estadoHeader = loading ? "consultando" : almacenCargado ? (data.length > 0 ? "datos" : "vacio") : undefined

  return (
    <div className="gen-page-root">
      <div className="gen-container ri-container">
        <HeaderGenerico
          titulo="Inventario de Rollos"
          subtitulo="Consulta por almacén y filtra los resultados en cada columna."
          icono={<Package size={20} />}
          estado={estadoHeader}
        />

        {error && (
          <div className="ri-alerta" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Cerrar"><IcoX /></button>
          </div>
        )}

        <section className="gen-upload-card-header">
          <form
            className="ri-barra"
            onSubmit={(e) => {
              e.preventDefault()
              cargarInventario()
            }}
          >
            <div className="gen-filtro-grupo">
              <label htmlFor="almacen">Almacén</label>
              <input
                id="almacen"
                inputMode="numeric"
                value={almacenInput}
                onChange={(e) => setAlmacenInput(e.target.value)}
                placeholder="Ej. 21"
                className="ri-input-almacen"
              />
            </div>
            <button type="submit" disabled={loading} className="gen-btn-submit">
              {loading ? <Spinner size={15} /> : <Search size={15} />}
              <span>{loading ? "Cargando…" : "Cargar"}</span>
            </button>

            {almacenCargado && (
              <span className="ri-resumen">
                Almacén <strong>{almacenCargado}</strong> · Mostrando{" "}
                <strong>{visibleRows.length.toLocaleString("es-MX")}</strong> de{" "}
                <strong>{filtered.length.toLocaleString("es-MX")}</strong>
                {filtered.length !== data.length && (
                  <> ({data.length.toLocaleString("es-MX")} totales)</>
                )}
              </span>
            )}

            <div className="ri-acciones">
              {activeFilterCount > 0 && (
                <button type="button" onClick={clearFilters} className="gen-btn-limpiar">
                  Limpiar filtros ({activeFilterCount})
                </button>
              )}
              {/* Botón de Exportar a Excel */}
              {almacenCargado && filtered.length > 0 && (
                <button
                  type="button"
                  onClick={exportarExcel}
                  className="gen-btn-outline"
                  title="Exportar registros actuales a Excel"
                >
                  <IcoDownload />
                  <span>Exportar Excel</span>
                </button>
              )}
            </div>
          </form>
        </section>

        {/* inv-root aporta las variables de color de la tabla; ri-tabla la adapta al template */}
        <div ref={scrollRef} className="inv-root ri-tabla">
          {!almacenCargado && !loading && !error ? (
            <div className="inv-empty">
              <Package size={40} />
              <p style={{ margin: 0 }}>
                Ingresa un almacén y presiona Cargar para ver el inventario.
              </p>
            </div>
          ) : (
            <table className="inv-table">
              <thead>
                <tr className="inv-thead-labels">
                  {COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className={col.numeric ? "inv-th-numeric" : undefined}
                      style={{ width: columnWidths[col.key], minWidth: columnWidths[col.key], maxWidth: columnWidths[col.key] }}
                    >
                      <div className="inv-th-content">
                        <span className="inv-th-text">{col.label}</span>
                        <div
                          className="inv-resizer"
                          onMouseDown={(e) => handleMouseDown(col.key, e)}
                        />
                      </div>
                    </th>
                  ))}
                </tr>
                <tr className="inv-thead-filters">
                  {COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      style={{ width: columnWidths[col.key], minWidth: columnWidths[col.key], maxWidth: columnWidths[col.key] }}
                    >
                      <input
                        aria-label={`Filtrar por ${col.label}`}
                        value={filters[col.key] ?? ""}
                        onChange={(e) => setFilter(col.key, e.target.value)}
                        placeholder="Filtrar…"
                        className={`inv-filter-input${col.numeric ? " inv-th-numeric" : ""}`}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, i) => (
                  <tr key={`${row.articulo}-${row.color}-${row.ubicacion}-${row.lote}-${i}`}>
                    {COLUMNS.map((col) => (
                      <td
                        key={col.key}
                        className={col.numeric ? "inv-td-numeric" : undefined}
                        style={{
                          width: columnWidths[col.key],
                          minWidth: columnWidths[col.key],
                          maxWidth: columnWidths[col.key],
                          textOverflow: "ellipsis",
                          overflow: "hidden"
                        }}
                      >
                        {formatValue(row[col.key], col.numeric)}
                      </td>
                    ))}
                  </tr>
                ))}

                {almacenCargado && filtered.length === 0 && !loading && (
                  <tr>
                    <td colSpan={COLUMNS.length} className="inv-no-rows">
                      No hay registros que coincidan con los filtros.
                    </td>
                  </tr>
                )}
              </tbody>

              {filtered.length > 0 && (
                <tfoot className="inv-tfoot">
                  <tr>
                    <td
                      colSpan={COLUMNS.length - 2}
                      className="inv-tfoot-label"
                    >
                      Totales ({filtered.length.toLocaleString("es-MX")} registros)
                    </td>
                    <td
                      className="inv-td-numeric"
                      style={{
                        width: columnWidths["inventarioFisico"],
                        minWidth: columnWidths["inventarioFisico"],
                        maxWidth: columnWidths["inventarioFisico"]
                      }}
                    >
                      {numberFormatter.format(totalFisico)}
                    </td>
                    <td
                      className="inv-td-numeric"
                      style={{
                        width: columnWidths["fisicoReservada"],
                        minWidth: columnWidths["fisicoReservada"],
                        maxWidth: columnWidths["fisicoReservada"]
                      }}
                    >
                      {numberFormatter.format(totalReservada)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {hasMore && (
            <div ref={sentinelRef} className="inv-sentinel">
              <Spinner size={15} />
              Cargando más registros…
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

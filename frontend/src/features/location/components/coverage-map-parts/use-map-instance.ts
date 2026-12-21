import { useEffect, useRef, useState } from 'react'
import { loadMapLibre, MAP_STYLE_URL } from '../../lib/map-config'
import type { MapArea } from '../../api/types'
import { MAP_LOCALE, toBounds, type MapInstance, type MapLibreModule } from './map-elements'

/** Crea el mapa una sola vez mientras haya sedes que mostrar; lo destruye al desmontar. */
export function useMapInstance(area: MapArea, wanted: boolean) {
  const [mapFailed, setMapFailed] = useState(false)
  const [mapReady, setMapReady] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapInstance | null>(null)
  const libRef = useRef<MapLibreModule | null>(null)
  const areaRef = useRef(area)
  useEffect(() => {
    areaRef.current = area
  })

  const showMap = wanted && !mapFailed

  useEffect(() => {
    if (!showMap) return
    let cancelled = false
    let map: MapInstance | null = null
    void (async () => {
      try {
        const lib = await loadMapLibre()
        const container = containerRef.current
        if (cancelled || !container) return
        libRef.current = lib
        const instance = new lib.Map({
          container,
          style: MAP_STYLE_URL,
          bounds: toBounds(areaRef.current),
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          attributionControl: false,
          locale: MAP_LOCALE,
        })
        map = instance
        let loaded = false
        instance.on('load', () => {
          loaded = true
        })
        instance.on('error', () => {
          if (!loaded && !cancelled) setMapFailed(true)
        })
        instance.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right')
        const attribution = new lib.AttributionControl({ compact: true })
        instance.addControl(attribution)
        // La atribución arranca plegada (solo el botón) también en anchos grandes.
        const collapse = () => attribution._container?.classList.remove('maplibregl-compact-show')
        instance.once('load', collapse)
        instance.once('idle', collapse)
        instance.touchZoomRotate.disableRotation()
        mapRef.current = instance
        setMapReady(true)
      } catch {
        if (!cancelled) setMapFailed(true)
      }
    })()
    return () => {
      cancelled = true
      setMapReady(false)
      mapRef.current = null
      map?.remove()
    }
  }, [showMap])

  return { containerRef, mapRef, libRef, areaRef, mapReady, showMap }
}

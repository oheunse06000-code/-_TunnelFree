import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  PanResponder,
  Platform,
  type ViewStyle,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, G, Path, Text as SvgText } from "react-native-svg";
import {
  bounds,
  fromScreen,
  gestureCamera,
  bounded,
  cameraFor,
  fitCamera,
  type MapPadding,
  point,
  screen,
  world,
  anchoredZoom,
  type Camera,
  type Region,
} from "../map/camera";
import { getTile, type DisplayTile } from "../map/data";
import { paint, roadWidths } from "../map/paint";
import type { Point, Place } from "../navigation/region";
export type PhoneMapHandle = {
  animateToRegion(r: Region, duration?: number): void;
  fitToCoordinates(
    points: Point[],
    options?: {
      edgePadding?: {
        left: number;
        right: number;
        top: number;
        bottom: number;
      };
      animated?: boolean;
    },
  ): void;
  northUp(): void;
  zoomBy(step: number): void;
};
type Props = {
  followOffset?: number;
  track: Point[];
  cycle: boolean;
  pathsLayer: boolean;
  onViewport(r: Region): void;
  large: boolean;
  markers: Place[];
  initialRegion: Region;
  dark: boolean;
  fix: (Point & { accuracy: number }) | null;
  fresh: boolean;
  heading: number | null;
  route: Point[];
  alternative: Point[];
  start: Place | null;
  destination: Place | null;
  onPanDrag(): void;
  onLongPress(p: Point): void;
  onPlace(p: Place): void;
  onNearby(places: Place[]): void;
};
const darkAreas: Record<string, string> = {
  building: "#353840",
  park: "#293f35",
  water: "#243e55",
};
const lightAreas: Record<string, string> = {
  building: "#e6e3dd",
  park: "#d7e6cf",
  water: "#b9dbea",
};
const colors: Record<string, string> = {
  food: "#e8a76c",
  cafe: "#c69573",
  shop: "#d1b575",
  health: "#79b6a1",
  station: "#74b3e7",
  place: "#9399a6",
  region: "#c3c8d2",
  road: "#a3a8b2",
};
export default forwardRef<PhoneMapHandle, Props>(function PhoneMap(props, ref) {
  const [size, setSize] = useState({ width: 390, height: 600 });
  const [camera, setCamera] = useState<Camera>(() =>
    cameraFor(props.initialRegion, 390, 600),
  );
  const [tiles, setTiles] = useState<{ key: string; data: DisplayTile }[]>([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const current = useRef({ camera, size, props });
  current.current = { camera, size, props };
  const container = useRef<React.ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  const stage = useRef<{
    camera: Camera;
    x: number;
    y: number;
    angle: number;
    span: number;
    time: number;
    touches: number;
  } | null>(null);
  const twoTap = useRef<{
    time: number;
    x: number;
    y: number;
    span: number;
    valid: boolean;
  } | null>(null);
  const quickZoom = useRef(false);
  const fitted = useRef<{ points: Point[]; padding: MapPadding } | null>(null);
  useEffect(() => {
    if (fitted.current)
      go(
        fitCamera(
          fitted.current.points,
          size.width,
          size.height,
          fitted.current.padding,
        ),
      );
  }, [size.width, size.height]);
  const requested = useRef(false),
    ready = useRef(false),
    long = useRef<ReturnType<typeof setTimeout> | null>(null),
    lastTap = useRef(0);
  function go(c: Camera) {
    setCamera(bounded(c));
  }
  useImperativeHandle(
    ref,
    () => ({
      animateToRegion(r) {
        fitted.current = null;
        requested.current = true;
        const { size } = current.current;
        const c = cameraFor(r, size.width, size.height);
        go({
          ...c,
          y:
            c.y -
            ((current.current.props.followOffset ?? 0) * size.height) /
              (256 * 2 ** c.zoom),
          bearing: current.current.camera.bearing,
        });
      },
      fitToCoordinates(pts, options) {
        if (!pts.length) return;
        const { size } = current.current,
          pad = options?.edgePadding ?? {
            left: 35,
            right: 35,
            top: 90,
            bottom: 45,
          };
        fitted.current = { points: pts, padding: pad };
        requested.current = true;
        go(fitCamera(pts, size.width, size.height, pad));
      },
      northUp() {
        fitted.current = null;
        go({ ...current.current.camera, bearing: 0 });
      },
      zoomBy(step) {
        fitted.current = null;
        const { camera } = current.current;
        go({ ...camera, zoom: camera.zoom + step });
      },
    }),
    [],
  );
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          fitted.current = null;
          const ts = e.nativeEvent.touches,
            { camera, props } = current.current;
          const a = ts[0],
            b = ts[1],
            x = b
              ? (a.pageX + b.pageX) / 2 - origin.current.x
              : a.pageX - origin.current.x,
            y = b
              ? (a.pageY + b.pageY) / 2 - origin.current.y
              : a.pageY - origin.current.y;
          quickZoom.current =
            ts.length === 1 && Date.now() - lastTap.current < 320;
          twoTap.current = b
            ? {
                time: Date.now(),
                x,
                y,
                span: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
                valid: true,
              }
            : null;
          stage.current = {
            camera,
            x,
            y,
            span: b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0,
            time: Date.now(),
            angle: b ? Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) : 0,
            touches: ts.length,
          };
          if (ts.length === 1)
            long.current = setTimeout(() => {
              const { camera, size, props } = current.current;
              props.onLongPress(
                fromScreen(x, y, camera, size.width, size.height),
              );
              if (stage.current) stage.current.time = 0;
            }, 650);
        },
        onPanResponderStart: (e) => {
          const [a, b] = e.nativeEvent.touches;
          if (a && b) {
            if (long.current) clearTimeout(long.current);
            twoTap.current = {
              time: Date.now(),
              x: (a.pageX + b.pageX) / 2 - origin.current.x,
              y: (a.pageY + b.pageY) / 2 - origin.current.y,
              span: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
              valid: true,
            };
          }
        },
        onPanResponderMove: (e) => {
          const st = stage.current;
          if (!st) return;
          const ts = e.nativeEvent.touches,
            a = ts[0],
            b = ts[1];
          if (!a) return;
          const x = b
              ? (a.pageX + b.pageX) / 2 - origin.current.x
              : a.pageX - origin.current.x,
            y = b
              ? (a.pageY + b.pageY) / 2 - origin.current.y
              : a.pageY - origin.current.y;
          if (Math.hypot(x - st.x, y - st.y) > 4 || b) {
            if (long.current) clearTimeout(long.current);
            current.current.props.onPanDrag();
          }
          const gesture = twoTap.current;
          if (
            b &&
            gesture &&
            (Math.hypot(x - gesture.x, y - gesture.y) > 8 ||
              Math.abs(
                Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) - gesture.span,
              ) > 8)
          )
            gesture.valid = false;
          if (quickZoom.current && !b && Math.abs(y - st.y) > 6) {
            if (long.current) clearTimeout(long.current);
            const { size } = current.current;
            go(
              anchoredZoom(
                st.camera,
                Math.max(5, Math.min(19, st.camera.zoom + (st.y - y) / 110)),
                st.x,
                st.y,
                size.width,
                size.height,
              ),
            );
            lastTap.current = 0;
            return;
          }
          if (ts.length !== st.touches) {
            stage.current = {
              ...st,
              camera: current.current.camera,
              x,
              y,
              touches: ts.length,
              angle: b ? Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) : 0,
              span: b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0,
            };
            return;
          }
          const zoom =
            b && st.span
              ? Math.max(
                  5,
                  Math.min(
                    19,
                    st.camera.zoom +
                      Math.log2(
                        Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) /
                          st.span,
                      ),
                  ),
                )
              : st.camera.zoom;
          const { size } = current.current;
          const bearing =
            (st.camera.bearing ?? 0) +
            (b
              ? ((Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) - st.angle) *
                  180) /
                Math.PI
              : 0);
          if (
            b &&
            twoTap.current &&
            Math.abs(bearing - (st.camera.bearing ?? 0)) > 5
          )
            twoTap.current.valid = false;
          go(
            gestureCamera(
              st.camera,
              zoom,
              bearing,
              st.x,
              st.y,
              x,
              y,
              size.width,
              size.height,
            ),
          );
        },
        onPanResponderRelease: (e) => {
          if (long.current) clearTimeout(long.current);
          const st = stage.current;
          stage.current = null;
          const g = twoTap.current;
          twoTap.current = null;
          if (g) {
            if (g.valid && Date.now() - g.time < 360) {
              const { camera, size } = current.current;
              go(
                anchoredZoom(
                  camera,
                  Math.max(5, camera.zoom - 1),
                  g.x,
                  g.y,
                  size.width,
                  size.height,
                ),
              );
            }
            return;
          }
          if (!st || st.touches !== 1 || Date.now() - st.time > 400) return;
          const x = e.nativeEvent.pageX - origin.current.x,
            y = e.nativeEvent.pageY - origin.current.y;
          if (Math.hypot(x - st.x, y - st.y) > 7) return;
          const now = Date.now(),
            { camera, size } = current.current;
          if (now - lastTap.current < 320) {
            go(
              anchoredZoom(
                camera,
                Math.min(19, camera.zoom + 1),
                x,
                y,
                size.width,
                size.height,
              ),
            );
            lastTap.current = 0;
            return;
          }
          lastTap.current = now;
          const marker = current.current.props.markers.find((p) => {
            const q = screen(p, camera, size.width, size.height);
            return Math.hypot(q.x - x, q.y - y) < 22;
          });
          const hit =
            marker ??
            visibleRef.current.labels.find(
              (p) => Math.hypot(p.x - x, p.y - y) < 26,
            );
          if (hit) {
            current.current.props.onPlace(hit);
          }
        },
        onPanResponderTerminate: () => {
          if (long.current) clearTimeout(long.current);
          stage.current = null;
        },
      }),
    [],
  );
  useEffect(
    () => () => {
      if (long.current) clearTimeout(long.current);
    },
    [],
  );
  const tileKeys = useMemo(() => {
    const z = camera.zoom < 9 ? 7 : camera.zoom < 13 ? 10 : 12;
    const scale = 256 * 2 ** camera.zoom,
      n = 2 ** z;
    const box = bounds(camera, size.width, size.height);
    const top = world({
      ...box,
      latitude: box.latitude + box.latitudeDelta / 2,
    });
    const bottom = world({
      ...box,
      latitude: box.latitude - box.latitudeDelta / 2,
    });
    const width = (box.longitudeDelta / 360) * scale,
      height = (bottom.y - top.y) * scale;
    const minx = Math.floor((camera.x - width / 2 / scale) * n),
      maxx = Math.floor((camera.x + width / 2 / scale) * n);
    const miny = Math.floor((camera.y - height / 2 / scale) * n),
      maxy = Math.floor((camera.y + height / 2 / scale) * n);
    const keys: string[] = [];
    for (let x = minx; x <= maxx; x++)
      for (let y = miny; y <= maxy; y++) keys.push(z + "_" + x + "_" + y);
    return keys.sort().join(",");
  }, [camera, size]);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    Promise.all(
      tileKeys
        .split(",")
        .map(async (key) => ({ key, data: await getTile(key) })),
    )
      .then((t) => {
        if (live) setTiles(t);
      })
      .catch(() => {
        if (live)
          setError("지도 자료를 불러오지 못했어요. 앱을 다시 열어 주세요.");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [tileKeys]);
  const visible = useMemo(
    () => paint(tiles, camera, size.width, size.height),
    [tiles, camera, size],
  );
  useEffect(() => {
    props.onViewport(bounds(camera, size.width, size.height));
  }, [camera, size, props.onViewport]);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const nearbyKey = visible.labels
    .filter((p) => p.kind !== "road" && p.kind !== "region")
    .map((p) => p.name)
    .join("|");
  useEffect(() => {
    props.onNearby(
      visibleRef.current.labels.filter(
        (p) => p.kind !== "road" && p.kind !== "region",
      ),
    );
  }, [nearbyKey]);
  function routePath(pts: Point[]) {
    return pts
      .map((p, i) => {
        const q = screen(p, camera, size.width, size.height);
        return (i ? "L" : "M") + q.x.toFixed(1) + "," + q.y.toFixed(1);
      })
      .join("");
  }
  const a = props.fix
    ? screen(props.fix, camera, size.width, size.height)
    : null;
  const radius = props.fix
    ? (Math.min(2000, props.fix.accuracy) * 256 * 2 ** camera.zoom) /
      (40075016 * Math.cos((props.fix.latitude * Math.PI) / 180))
    : 0;
  const paths = visible.paths,
    areas = props.dark ? darkAreas : lightAreas;
  return (
    <View
      ref={container}
      style={[
        StyleSheet.absoluteFill,
        { zIndex: 0 },
        Platform.OS === "web" ? ({ touchAction: "none" } as ViewStyle) : {},
      ]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width < 1 || height < 1) return;
        container.current?.measureInWindow((x, y) => {
          origin.current = { x, y };
        });
        setSize({ width, height });
        if (!ready.current) {
          ready.current = true;
          if (!requested.current)
            go(cameraFor(props.initialRegion, width, height));
        }
      }}
    >
      <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
        <Svg
          pointerEvents="none"
          width="100%"
          height="100%"
          viewBox={"0 0 " + size.width + " " + size.height}
        >
          <Path
            d={"M0 0H" + size.width + "V" + size.height + "H0Z"}
            fill={props.dark ? "#26292f" : "#f2f1ed"}
          />
          {Object.entries(paths)
            .filter(([k]) => k.startsWith("a:"))
            .sort(
              ([a], [b]) =>
                Number(a === "a:building") - Number(b === "a:building"),
            )
            .map(([k, d]) => (
              <Path
                key={k}
                d={d}
                fill={areas[k.slice(2)] ?? areas.park}
                stroke={
                  k === "a:building"
                    ? props.dark
                      ? "#4a4d55"
                      : "#d7d2c9"
                    : "none"
                }
                strokeWidth={0.55}
              />
            ))}
          {Object.keys(roadWidths)
            .reverse()
            .map((k) =>
              paths["r:" + k] ? (
                <Path
                  key={k}
                  d={paths["r:" + k]}
                  fill="none"
                  stroke={props.dark ? "#171a20" : "#d0ccc5"}
                  strokeWidth={
                    roadWidths[k] * (camera.zoom < 13 ? 0.55 : 1) + 2
                  }
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null,
            )}
          {Object.keys(roadWidths)
            .reverse()
            .map((k) =>
              paths["r:" + k] ? (
                <Path
                  key={k}
                  d={paths["r:" + k]}
                  fill="none"
                  stroke={
                    k === "water"
                      ? areas.water
                      : k === "motorway" || k === "trunk"
                        ? props.dark
                          ? "#727f99"
                          : "#e7b875"
                        : props.dark
                          ? "#565d6b"
                          : "#fffdf8"
                  }
                  strokeWidth={roadWidths[k] * (camera.zoom < 13 ? 0.55 : 1)}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={
                    ["footway", "path", "steps"].includes(k) ? "2 3" : undefined
                  }
                />
              ) : null,
            )}
          {props.alternative.length > 1 && (
            <Path
              d={routePath(props.alternative)}
              fill="none"
              stroke="#b2a1ff"
              strokeWidth={5}
              strokeDasharray="9 5"
            />
          )}
          {props.route.length > 1 && (
            <>
              <Path
                d={routePath(props.route)}
                fill="none"
                stroke="#ffffff"
                strokeWidth={9}
              />
              <Path
                d={routePath(props.route)}
                fill="none"
                stroke="#3186ff"
                strokeWidth={6}
                strokeLinejoin="round"
              />
            </>
          )}
          {[
            [props.cycle, "cycleway", "#1bbb83"],
            [props.pathsLayer, "path", "#e49d42"],
            [props.pathsLayer, "track", "#ddae60"],
          ].map(([enabled, k, color]) =>
            enabled && paths["r:" + k] ? (
              <Path
                key={String(k)}
                d={paths["r:" + k]}
                fill="none"
                stroke={String(color)}
                strokeWidth={3}
              />
            ) : null,
          )}
          {visible.labels.map((p) => (
            <G key={p.name} opacity={p.kind === "road" ? 0.85 : 1}>
              {p.kind !== "road" && p.kind !== "region" && (
                <Circle
                  cx={p.x - 5}
                  cy={p.y - 4}
                  r={7}
                  fill={colors[p.kind] ?? colors.place}
                  stroke={props.dark ? "#1d1f24" : "#fff"}
                  strokeWidth={1.5}
                />
              )}
              <SvgText
                x={p.x + (p.kind === "road" || p.kind === "region" ? 0 : 7)}
                y={p.y}
                fontSize={
                  (p.kind === "region" ? 14 : p.kind === "road" ? 10 : 11) *
                  (props.large ? 1.3 : 1)
                }
                fontWeight={p.kind === "region" ? "700" : "500"}
                fill={props.dark ? "#e4e5eb" : "#303947"}
                stroke={props.dark ? "#26292f" : "#f2f1ed"}
                strokeWidth={3}
                strokeLinejoin="round"
                textAnchor={
                  p.kind === "region" || p.kind === "road" ? "middle" : "start"
                }
              >
                {p.name.length > 14 ? p.name.slice(0, 13) + "…" : p.name}
              </SvgText>
              <SvgText
                x={p.x + (p.kind === "road" || p.kind === "region" ? 0 : 7)}
                y={p.y}
                fontSize={
                  (p.kind === "region" ? 14 : p.kind === "road" ? 10 : 11) *
                  (props.large ? 1.3 : 1)
                }
                fontWeight={p.kind === "region" ? "700" : "500"}
                fill={props.dark ? "#e4e5eb" : "#303947"}
                textAnchor={
                  p.kind === "region" || p.kind === "road" ? "middle" : "start"
                }
              >
                {p.name.length > 14 ? p.name.slice(0, 13) + "…" : p.name}
              </SvgText>
            </G>
          ))}
          {!!props.track.length && (
            <Path
              d={routePath(props.track)}
              fill="none"
              stroke="#c08bff"
              strokeWidth={5}
              strokeDasharray="8 5"
            />
          )}
          {props.markers.map((m, i) => {
            const q = screen(m, camera, size.width, size.height);
            if (q.x < 0 || q.y < 0 || q.x > size.width || q.y > size.height)
              return null;
            return (
              <G key={i}>
                <Circle
                  cx={q.x}
                  cy={q.y}
                  r={5}
                  fill="#ffba43"
                  stroke="#322513"
                />
                <SvgText
                  x={q.x + 7}
                  y={q.y - 6}
                  fill={props.dark ? "white" : "black"}
                  fontSize={12}
                >
                  {m.name}
                </SvgText>
              </G>
            );
          })}
          {[props.start, props.destination].map((p, i) => {
            if (!p) return null;
            const q = screen(p, camera, size.width, size.height);
            return (
              <G key={i}>
                <Circle
                  cx={q.x}
                  cy={q.y}
                  r={12}
                  fill={i ? "#ee6857" : "#16ab79"}
                  stroke="#fff"
                  strokeWidth={2}
                />
                <SvgText
                  x={q.x}
                  y={q.y + 4}
                  fontSize={10}
                  fill="white"
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {i ? "도착" : "출발"}
                </SvgText>
              </G>
            );
          })}
          {a && (
            <G>
              {props.fix!.accuracy < 2000 && (
                <Circle
                  cx={a.x}
                  cy={a.y}
                  r={Math.max(16, radius)}
                  fill="rgba(40,135,255,0.13)"
                  stroke="rgba(64,142,254,0.3)"
                  strokeWidth={1}
                />
              )}
              {props.fresh && props.heading !== null && (
                <G
                  transform={`rotate(${props.heading + (camera.bearing ?? 0)} ${a.x} ${a.y})`}
                >
                  <Path
                    d={
                      "M" +
                      (a.x - 23) +
                      "," +
                      (a.y - 10) +
                      "L" +
                      a.x +
                      "," +
                      (a.y - 42) +
                      "L" +
                      (a.x + 23) +
                      "," +
                      (a.y - 10) +
                      "Z"
                    }
                    fill="rgba(49,140,255,.22)"
                  />
                  <Path
                    d={
                      "M" +
                      (a.x - 6) +
                      "," +
                      (a.y - 18) +
                      "L" +
                      a.x +
                      "," +
                      (a.y - 29) +
                      "L" +
                      (a.x + 6) +
                      "," +
                      (a.y - 18) +
                      "Z"
                    }
                    fill="#3186ff"
                    stroke="white"
                    strokeWidth={2}
                  />
                </G>
              )}
              <Circle
                cx={a.x}
                cy={a.y}
                r={9}
                fill={props.fresh ? "#287eff" : "#8c94a1"}
                stroke="white"
                strokeWidth={3}
              />
            </G>
          )}
        </Svg>
      </View>
      {(loading || !!error) && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: size.height / 2,
            left: 35,
            right: 35,
            alignItems: "center",
          }}
        >
          {loading ? (
            <ActivityIndicator color="#569aff" />
          ) : (
            <Text style={{ color: props.dark ? "white" : "black" }}>
              {error}
            </Text>
          )}
        </View>
      )}
      <View
        pointerEvents="none"
        style={{ position: "absolute", left: 12, bottom: 12 }}
      >
        <Text
          style={{ fontSize: 10, color: props.dark ? "#c2c8d4" : "#4b5665" }}
        >
          © OpenStreetMap contributors
        </Text>
        <Text
          style={{ fontSize: 9, color: props.dark ? "#a2a8b5" : "#4b5665" }}
        >
          {Math.round(
            (size.width / (256 * 2 ** camera.zoom)) *
              40075016 *
              Math.cos((point(camera.x, camera.y).latitude * Math.PI) / 180),
          )}{" "}
          m 너비
        </Text>
      </View>
    </View>
  );
});

import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';

interface EChartBoxProps {
  option: echarts.EChartsCoreOption;
  height?: number;
  title?: string;
  onImageReady?: (dataUrl: string) => void;
}

export function EChartBox({ option, height = 270, title, onImageReady }: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = echarts.init(containerRef.current, undefined, { renderer: 'canvas' });
    instanceRef.current = chart;

    const ro = new ResizeObserver(() => {
      if (!chart.isDisposed()) {
        chart.resize();
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      if (!chart.isDisposed()) {
        chart.dispose();
      }
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart || chart.isDisposed()) return;
    let captured = false;
    const capture = () => {
      if (!onImageReady || captured || chart.isDisposed()) return;
      captured = true;
      try {
        const url = chart.getDataURL({ type: 'png', pixelRatio: 2 });
        if (url) onImageReady(url);
      } catch {
        // ignore export failure
      }
    };

    if (onImageReady) {
      chart.on('finished', capture);
    }
    chart.setOption(option, true);

    const fallbackTimer = onImageReady ? setTimeout(capture, 420) : undefined;
    return () => {
      if (onImageReady) {
        chart.off('finished', capture);
      }
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [option, onImageReady]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={title || 'Interactive chart'}
      style={{ height: `${height}px`, width: '100%' }}
    />
  );
}

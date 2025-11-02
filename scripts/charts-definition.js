export function createTemperatureChart() {
  return Highcharts.chart('chart-temperature', {
    chart: {
      type: 'line',
      zoomType: 'x'
    },
    title: {
      text: 'Temperature'
    },
    xAxis: {
      type: 'datetime',
      title: {
        text: 'Time'
      }
    },
    yAxis: {
      title: {
        text: 'Temperature (°C)'
      }
    },
    series: [{
      name: 'Temperature',
      data: []
    }]
  });
}

export function createPressureChart() {
  return Highcharts.chart('chart-pressure', {
    chart: {
      type: 'line',
      zoomType: 'x'
    },
    title: {
      text: 'Pressure'
    },
    xAxis: {
      type: 'datetime',
      title: {
        text: 'Time'
      }
    },
    yAxis: {
      title: {
        text: 'Pressure (hPa)'
      }
    },
    series: [{
      name: 'Pressure',
      data: []
    }]
  });
}
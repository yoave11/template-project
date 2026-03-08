export enum MetricName {
  CPUUtilization = 'CPUUtilization',
  NetworkIn = 'NetworkIn',
  NetworkOut = 'NetworkOut',
}

export enum MetricStatistic {
  Average = 'Average',
  Maximum = 'Maximum',
  Minimum = 'Minimum',
  SampleCount = 'SampleCount',
  Sum = 'Sum',
}

export enum ResourceState {
  Running = 'running',
  Terminated = 'terminated',
  Pending = 'pending',
}

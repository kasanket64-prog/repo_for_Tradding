export interface FeedProviderReadiness {
  id: string;
  name: string;
  category: 'AUTHORIZED_VENDOR' | 'RETAIL_BROKER';
  requiredEnvVars: string[];
  presentEnvVars: string[];
  configured: boolean;
  supportsOptionChain: boolean;
  staticIpRequiredForOrders: boolean;
  notes: string;
}

export interface LiveFeedReadinessSummary {
  activeFeedMode: 'simulated' | 'broker';
  configuredProviders: number;
  providers: FeedProviderReadiness[];
  sampleEnvLocal: string;
}

const PROVIDER_DEFS: Array<{
  id: string;
  name: string;
  category: 'AUTHORIZED_VENDOR' | 'RETAIL_BROKER';
  requiredEnvVars: string[];
  supportsOptionChain: boolean;
  staticIpRequiredForOrders: boolean;
  notes: string;
}> = [
  {
    id: 'truedata',
    name: 'TrueData (NSE Info-Vendor)',
    category: 'AUTHORIZED_VENDOR',
    requiredEnvVars: ['TRUEDATA_USERNAME', 'TRUEDATA_PASSWORD'],
    supportsOptionChain: true,
    staticIpRequiredForOrders: false,
    notes: 'Authorized NSE real-time data vendor for multi-user commercial SaaS display.',
  },
  {
    id: 'dhanhq',
    name: 'DhanHQ v2',
    category: 'RETAIL_BROKER',
    requiredEnvVars: ['DHAN_CLIENT_ID', 'DHAN_ACCESS_TOKEN'],
    supportsOptionChain: true,
    staticIpRequiredForOrders: true,
    notes: 'Binary WebSocket + Option Chain v2; personal or BYOB session use.',
  },
  {
    id: 'zerodha-kite',
    name: 'Zerodha Kite Connect',
    category: 'RETAIL_BROKER',
    requiredEnvVars: ['KITE_API_KEY', 'KITE_ACCESS_TOKEN'],
    supportsOptionChain: false,
    staticIpRequiredForOrders: true,
    notes: 'KiteTicker WebSocket + Historical REST; requires daily 2FA login flow.',
  },
  {
    id: 'upstox',
    name: 'Upstox API v2',
    category: 'RETAIL_BROKER',
    requiredEnvVars: ['UPSTOX_ACCESS_TOKEN'],
    supportsOptionChain: true,
    staticIpRequiredForOrders: true,
    notes: 'Protobuf streamer + NSE option chain REST endpoint.',
  },
  {
    id: 'fyers',
    name: 'Fyers API v3',
    category: 'RETAIL_BROKER',
    requiredEnvVars: ['FYERS_APP_ID', 'FYERS_ACCESS_TOKEN'],
    supportsOptionChain: true,
    staticIpRequiredForOrders: true,
    notes: 'WebSocket data socket + multi-timeframe candle history.',
  },
];

export function getLiveFeedReadiness(
  env: Record<string, string | undefined> = process.env,
): LiveFeedReadinessSummary {
  const providers: FeedProviderReadiness[] = PROVIDER_DEFS.map((def) => {
    const presentEnvVars = def.requiredEnvVars.filter((key) => {
      const val = env[key];
      return typeof val === 'string' && val.trim().length > 0;
    });
    return {
      ...def,
      presentEnvVars,
      configured: presentEnvVars.length === def.requiredEnvVars.length,
    };
  });

  const configuredProviders = providers.filter((p) => p.configured).length;
  const activeFeedMode =
    env.ORDERBLOCK_FEED_MODE === 'live' && configuredProviders > 0
      ? 'broker'
      : 'simulated';

  const sampleEnvLocal = [
    '# Switch to broker when vendor/broker credentials below are set',
    'ORDERBLOCK_FEED_MODE=simulated',
    '',
    '# Recommended for multi-user SaaS (NSE Authorized Vendor)',
    'TRUEDATA_USERNAME=',
    'TRUEDATA_PASSWORD=',
    '',
    '# Or single-user / BYOB Broker Keys',
    'DHAN_CLIENT_ID=',
    'DHAN_ACCESS_TOKEN=',
    'KITE_API_KEY=',
    'KITE_ACCESS_TOKEN=',
  ].join('\n');

  return {
    activeFeedMode,
    configuredProviders,
    providers,
    sampleEnvLocal,
  };
}

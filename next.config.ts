import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Reason: 这些是 server-only 原生/重型包,让 Next 运行时直接 require,不打包进 bundle。
  // node-cron: 否则 turbopack/webpack 报 EISDIR;
  // @libsql/fast-xml-parser: 含原生/动态依赖,external 更稳。
  serverExternalPackages: [
    'node-cron',
    '@libsql/client',
    'fast-xml-parser',
    // OTel/Phoenix tracing: 含原生/protobuf 依赖,让运行时直接 require,不进 webpack bundle
    '@opentelemetry/api',
    '@opentelemetry/resources',
    '@opentelemetry/sdk-trace-node',
    '@opentelemetry/exporter-trace-otlp-proto',
  ],
  async headers() {
    return [
      {
        // persona 3D 模型:默认 max-age=0 且 CF 不缓存 .vrm(DYNAMIC),每次都要经隧道回源。
        // 文件按名版本化(换模型 = 换文件名),immutable 长缓存安全。
        // 长缓存只管第二次以后;第一次的快慢看文件大小,模型要先用 scripts/compress-avatar.ts 压小。
        source: '/persona/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ]
  },
}

export default nextConfig

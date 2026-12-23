/** Local API service has no Harness host; these stubs keep the adapter standalone. */
export function hostImageTarget(width: number, height: number, maxBytes: number) {
  return { width, height, maxBytes, maxImageBytes: maxBytes, imageTargetBytes: maxBytes }
}

export class LlmAdapterBase {
  providerInfo(provider: string): object { return { id: provider, name: provider } }
  providerRetryPolicy(): unknown { return undefined }
  imageRequestPricing(): unknown { return undefined }
  imageRequestTarget(_provider: string, _model: string, image: { width: number; height: number; bytes: number }): object {
    return hostImageTarget(image.width, image.height, image.bytes)
  }
  async listModels(_provider: string): Promise<unknown[]> { return [] }
  async resolveModel(provider: string, model: string): Promise<object> { return { provider, id: model, name: model } }
}

export const hostAttributionHeaders = (): Record<string, string> => ({
  'user-agent': 'doubao-local-bridge/0.1.0',
})

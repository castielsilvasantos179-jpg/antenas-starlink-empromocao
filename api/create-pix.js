/**
 * api/create-pix.js
 * Função Serverless para Vercel - Cria transação PIX na BlackCatPay
 *
 * Integração com BlackCatPay API v1
 * Documentação: https://docs.blackcatpay.com.br/
 */

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  try {
    const body = req.body || {};
    console.log('[create-pix] Recebido no frontend:', JSON.stringify(body));

    const apiKey = process.env.BLACKCATPAY_API_KEY;

    if (!apiKey || apiKey === 'sua_api_key_aqui') {
      return res.status(500).json({ 
        error: 'Chave BlackCatPay não configurada nas variáveis de ambiente.' 
      });
    }

    // 1. Normalização do CPF
    const cpfDigits = String(body.customer?.document || '').replace(/\D/g, '');

    // 2. Normalização do Telefone
    // BlackCatPay espera apenas números (sem formatação)
    const phoneRaw = String(body.customer?.phone || '').replace(/\D/g, '');

    // 3. Mapeamento de Itens
    // BlackCatPay usa "title", "unitPrice" (em centavos), "quantity", "tangible"
    const items = (body.items || []).map(item => ({
      title: (item.name || item.title || 'Produto').substring(0, 255),
      quantity: Math.max(1, parseInt(item.quantity) || 1),
      unitPrice: Math.max(0, parseInt(item.unit_price || item.unitPrice) || 0),
      tangible: true // Produtos físicos (Starlink)
    }));

    if (items.length === 0) {
      return res.status(400).json({ error: 'Ao menos um item é obrigatório.' });
    }

    // 4. Montagem do Payload Final (Conforme Documentação BlackCatPay)
    const blackcatPayload = {
      amount: parseInt(body.amount),
      currency: 'BRL',
      paymentMethod: 'pix',
      items: items,
      customer: {
        name: (body.customer?.name || 'Cliente').substring(0, 255),
        email: body.customer?.email || '',
        phone: phoneRaw,
        document: {
          type: cpfDigits.length === 11 ? 'cpf' : 'cnpj',
          number: cpfDigits
        }
      },
      shipping: {
        name: (body.customer?.name || 'Cliente').substring(0, 255),
        street: (body.shipping?.street || '').substring(0, 255),
        number: String(body.shipping?.street_number || body.shipping?.streetNumber || 'S/N').substring(0, 20),
        neighborhood: (body.shipping?.neighborhood || '').substring(0, 255),
        city: (body.shipping?.city || '').substring(0, 255),
        state: (body.shipping?.state || '').substring(0, 2).toUpperCase(),
        zipCode: String(body.shipping?.zip_code || body.shipping?.zipCode || '').replace(/\D/g, '').substring(0, 8),
        complement: (body.shipping?.complement || '').substring(0, 255)
      },
      pix: {
        expiresInDays: 1
      },
      metadata: body.metadata || { product: 'Starlink' },
      externalRef: body.externalRef || `ORD-${Date.now()}`,
      postbackUrl: process.env.BLACKCATPAY_POSTBACK_URL || `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}/api/webhook`
    };

    console.log('[create-pix] Enviando para BlackCatPay:', JSON.stringify(blackcatPayload));

    const response = await fetch('https://api.blackcatpay.com.br/api/sales/create-sale', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey
      },
      body: JSON.stringify(blackcatPayload)
    });

    const responseStatus = response.status;
    const responseText = await response.text();
    console.log(`[create-pix] Resposta BlackCatPay (${responseStatus}):`, responseText);

    let responseJson;
    try {
      responseJson = JSON.parse(responseText);
    } catch (e) {
      responseJson = { error: 'Erro ao processar resposta da API', raw: responseText };
    }

    if (responseStatus !== 200 && responseStatus !== 201) {
      return res.status(responseStatus).json({
        error: responseJson.message || responseJson.error || 'Erro na API BlackCatPay',
        details: responseJson,
        status: responseStatus
      });
    }

    // Normalização para o Frontend em caso de Sucesso
    // BlackCatPay retorna: { success: true, data: { transactionId, status, pix: { qrCode, qrCodeUrl }, ... } }
    const txData = responseJson.data || responseJson;
    const pixObj = txData.pix || {};
    
    const normalizedResponse = {
      ...responseJson,
      transactionId: txData.transactionId || txData.id,
      calculatedAmount: txData.amount,
      pixCode: pixObj.qrCode || pixObj.qr_code || null,
      pixQrCodeUrl: pixObj.qrCodeUrl || pixObj.qr_code_url || 
                    (pixObj.qrCode ? `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixObj.qrCode)}` : null),
      status: txData.status || 'PENDING'
    };

    return res.status(200).json(normalizedResponse);

  } catch (err) {
    console.error('[create-pix] Erro Crítico:', err);
    return res.status(500).json({ 
      error: 'Erro interno no servidor de checkout', 
      detail: err.message 
    });
  }
};

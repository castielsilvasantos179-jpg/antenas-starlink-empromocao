/**
 * api/transaction.js
 * Função Serverless para Vercel - Consulta status de transação PIX na BlackCatPay
 *
 * Integração com BlackCatPay API v1
 * Documentação: https://docs.blackcatpay.com.br/
 */

module.exports = async (req, res) => {
  // Apenas GET é permitido
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  try {
    const { id } = req.query;

    if (!id) {
      return res.status(400).json({ error: 'ID da transação não fornecido' });
    }

    const apiKey = process.env.BLACKCATPAY_API_KEY;

    if (!apiKey || apiKey === 'sua_api_key_aqui') {
      return res.status(500).json({ error: 'Chave BlackCatPay não configurada' });
    }

    // BlackCatPay usa autenticação via header X-API-Key
    const response = await fetch(`https://api.blackcatpay.com.br/api/sales/${id}`, {
      method: 'GET',
      headers: {
        'X-API-Key': apiKey,
        'Accept': 'application/json'
      }
    });

    const text = await response.text();
    let json;
    try { 
      json = JSON.parse(text); 
    } catch (e) { 
      json = { error: 'Resposta inválida da BlackCatPay', raw: text }; 
    }

    // Normalizar resposta para o frontend (compatibilidade com checkout pages)
    if (json && (json.data || json.transactionId || json.id)) {
      const txData = json.data || json;
      
      // Normalizar status para PAID se for PAID ou COMPLETED
      const status = txData.status || json.status;
      if (status === 'PAID' || status === 'COMPLETED' || status === 'paid') {
        json.status = 'PAID';
        if (txData.status) txData.status = 'PAID';
      }

      const pixObj = txData.pix || {};
      
      // Adicionar campos de compatibilidade se necessário
      if (!json.transactionId) json.transactionId = txData.transactionId || txData.id;
      if (!json.calculatedAmount) json.calculatedAmount = txData.amount;
      if (!json.pixCode) json.pixCode = pixObj.qrCode || pixObj.qr_code || null;
      if (!json.pixQrCodeUrl) json.pixQrCodeUrl = pixObj.qrCodeUrl || pixObj.qr_code_url || null;
      
      // Manter estrutura original do PIX também
      if (pixObj && !pixObj.qr_code) pixObj.qr_code = pixObj.qrCode;
      if (pixObj && !pixObj.qr_code_url) pixObj.qr_code_url = pixObj.qrCodeUrl;
    }

    return res.status(response.status || 200).json(json);
  } catch (err) {
    console.error('[transaction] Erro:', err);
    return res.status(500).json({ error: 'Erro ao consultar transação', detail: String(err) });
  }
};

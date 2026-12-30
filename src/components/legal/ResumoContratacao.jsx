import { Texto } from './LegalPage.jsx';
import './legal.css';

// Resumo do contrato antes do pagamento (Decreto 7.962/2013, arts. 2º, 4º e 5º).
// `preco` já formatado, por exemplo "R$ 24,90".
export default function ResumoContratacao({ preco, arrependimento = 7 }) {
  return (
    <section className="legal resumo">
      <h3>Resumo da compra</h3>
      <ul>
        <li><strong>{preco}, uma vez só.</strong> Sem mensalidade, sem renovação.</li>
        <li>Libera nesta conta a leitura do catálogo e o envio das suas HQs. O catálogo muda e pode ter poucas HQs ou nenhuma.</li>
        <li>Você tem {arrependimento} dias, a partir do pagamento, para se arrepender e receber 100% de volta, mesmo que já tenha usado.</li>
      </ul>
      <p><Texto>{'Fornecedor: {{nome}}, {{documento}}. {{endereco}}. Contato: {{email}}. Pagamento processado por {{pagamento}}.'}</Texto></p>
      <p>Leia os <a href="#/termos" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="#/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.</p>
    </section>
  );
}

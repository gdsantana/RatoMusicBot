# Dependências da interface do mixer

O estado do mixer não fornece amostras ou níveis de áudio. Uma futura visualização de waveform real depende de expor esses dados por canal, com atualização limitada para não sobrecarregar o cliente.

A API não fornece volume geral independente. Um futuro controle precisa de um ganho master no mixer de áudio, aplicado depois dos ganhos individuais para preservar suas proporções. Alterar volumes individuais em sequência não oferece a mesma garantia, especialmente quando outros clientes controlam o mixer.

A API também não oferece um comando de retry para uma faixa com erro. A interface orienta remover e adicionar a faixa novamente; um botão de retry funcional depende de uma operação de backend que recrie a fonte da faixa e informe erros ao cliente.

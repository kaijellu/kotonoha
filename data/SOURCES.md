# Источники и лицензии

| Материал | Источник и условия |
| --- | --- |
| Написания, чтения, части речи, английские значения | [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html), © James William Breen и Electronic Dictionary Research and Development Group. [Лицензия EDRDG](https://www.edrdg.org/edrdg/licence.html), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |
| Значения, онъёми, кунъёми, черты и номера ключей | [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project), © James William Breen и EDRDG. [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |
| Приблизительные уровни современной шкалы JLPT | [Jonathan Waller (Tanos)](https://www.tanos.co.uk/jlpt/), Creative Commons Attribution, через [yomitan-jlpt-vocab](https://github.com/stephenmk/yomitan-jlpt-vocab) и [JLPT_Vocabulary](https://github.com/Bluskyo/JLPT_Vocabulary). Глоссарий связывается с уровнем по паре из JMdict ID и чтения. Числа старого JLPT из KANJIDIC2 не преобразуются в N-уровни. |
| Предложения и их английские переводы | Участники [Tatoeba](https://tatoeba.org/en/downloads), выборка [ManyThings](https://www.manythings.org/anki/) от 13 февраля 2026 г., [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/). Идентификаторы и имена авторов обеих реплик сохранены в каждой записи. |
| Русские глоссы | Учебные русские переводы составлены по японскому написанию, чтению и английским глоссам. Русский слой JMdict не включён, поскольку документация EDRDG указывает отдельные авторские права переводчиков. |
| Чтения частей слов | Небольшой редакционный список в context.tsv. Сопоставления заданы по позиции символа, без автоматического деления чтения. |

Производные выборки словарей и редакционная разметка в JSON распространяются под CC BY-SA 4.0. Исходные пары предложений сохраняют лицензию Tatoeba. Разработчики KOTONOHA не претендуют на авторские права на исходные данные EDRDG и Tatoeba.

## Воспроизведение

Сохраните в отдельный каталог `JMdict.gz` и `kanjidic2.xml.gz` из [каталога EDRDG](https://www.edrdg.org/pub/Nihongo/), `n5.csv` и `n4.csv` из [original_data](https://github.com/stephenmk/yomitan-jlpt-vocab/tree/main/original_data), [JLPT_kanji_ALL.csv](https://github.com/Bluskyo/JLPT_Vocabulary/blob/main/data/kanji/results/JLPT_kanji_ALL.csv) под именем `jlpt-kanji.csv` и [jpn-eng.zip](https://www.manythings.org/anki/jpn-eng.zip). Запустите `python -m pip install pykakasi==2.3.0`, затем `python data/build_seed.py <каталог>`. Версии входных файлов фиксирует `SHA256SUMS`. Наличие архива у поставщика со временем может измениться. При обычном запуске достаточно прилагаемого seed.json.

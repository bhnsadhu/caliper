# Credits

Caliper's own code is under the [MIT License](LICENSE). The data, pictures and libraries below keep their own terms, and one of them matters if you want to build on this: BodyM is for non-commercial use, and so is everything learned from it.

## Data

| What | From | Terms | Where it ends up |
| --- | --- | --- | --- |
| Outlines and 3D-scanned girths of 2,505 volunteers | [BodyM](https://registry.opendata.aws/bodym/), Amazon. Ruiz et al., *Human Body Measurement Estimation with Adversarial Augmentation*, 3DV 2022 | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) | `src/model/measure.bin`, `mannequin.json`, `example.json`, `twins.json`, `fixtures.json`, `public/example/outline.png` |
| DXA scans and body measures, 1999 to 2018 | [NHANES](https://wwwn.cdc.gov/nchs/nhanes/), National Center for Health Statistics, CDC | Public domain | `src/model/fat.json`, `report.json` |
| 252 men weighed under water | Johnson, *Fitting Percentage of Body Fat to Simple Body Measurements*, Journal of Statistics Education 1996, via [OpenML](https://www.openml.org/d/560) | Free for non-commercial use, by permission of A. Garth Fisher | one check in `ml/report.py` |

## Pictures

| What | From | Terms | Changes |
| --- | --- | --- | --- |
| Sliding vernier caliper, 2004.51.42 (`public/art/caliper-*.webp`, `public/card.jpg`, `docs/screenshots/demo.gif`) | [Auckland War Memorial Museum Tāmaki Paenga Hira](https://api.aucklandmuseum.com/id/humanhistory/object/608715), photos [1](https://commons.wikimedia.org/wiki/File:Sliding_vernier_caliper_(AM_2004.51.42-1).jpg) and [7](https://commons.wikimedia.org/wiki/File:Sliding_vernier_caliper_(AM_2004.51.42-7).jpg) on Wikimedia Commons | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Cut out. The slider was parted from the beam, and the stretch of beam it used to cover was redrawn from the rest. The dark close-up is a blue negative |
| Six heads from *Vier Bücher von menschlicher Proportion*, 1528 (`public/art/durer-1528.webp`) | Albrecht Dürer, [The Metropolitan Museum of Art](https://www.metmuseum.org/art/collection/search/358330) | Public domain (CC0) | Lines lifted off the paper and turned white |

## Software

| What | Terms |
| --- | --- |
| [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (code and weights), Google | Apache 2.0 |
| [React](https://react.dev) | MIT |
| [Archivo](https://github.com/Omnibus-Type/Archivo), Omnibus-Type | SIL Open Font License 1.1 |

# Hướng dẫn cập nhật luận văn Nhóm 009

## Cách sử dụng tài liệu

Tài liệu này được viết để dùng trực tiếp khi chỉnh sửa file `Nhom009_KLTN.docx`. Mỗi nội dung được chia thành ba phần cố định: mục cần sửa để xác định đúng chương, mục và vị trí trong DOCX; nội dung trước khi sửa để nhận diện phần đang có; và nội dung sau khi cập nhật là đoạn văn hoàn chỉnh có thể copy và dán vào luận văn. Số trang được ghi theo bản DOCX hiện tại, vì vậy sau khi dàn trang lại cần ưu tiên tên chương và tên mục thay vì chỉ dựa vào số trang.

Các đoạn cập nhật dưới đây được xây dựng theo source backend và AI service hiện có. Những công nghệ không có bằng chứng trong source như camera, YOLO, MobileNetV3, FIS, FCM, LightGBM, LSTM và Isolation Forest không được mô tả như chức năng đã triển khai. Các số liệu mô hình nếu được giữ lại phải ghi rõ là kết quả trên dữ liệu mô phỏng hoặc benchmark model-only, không phải kết quả đo tại trang trại.

## Phần 1. Phần đầu tài liệu và tóm tắt

### 1.1. Thông tin trên trang bìa và trang ký

#### Mục cần sửa

Sửa các trang bìa tiếng Việt khoảng trang 1–40, bìa tiếng Anh khoảng trang 41–58 và các trang ký có thông tin ngày tháng, tên đề tài, giảng viên và sinh viên.

#### Nội dung trước khi sửa

Trong file DOCX hiện tại, dòng “TP. HỒ CHÍ MINH, THÁNG 12 NĂM 2026” bị lặp nhiều lần trên một số trang. Tên đề tài tiếng Việt cũng có cách diễn đạt chưa tự nhiên và bị lặp ý “hệ thống phần mềm quản lý và cảnh báo tự động cho hệ thống cho tôm ăn thông minh”. Các trang bìa tiếng Việt và tiếng Anh cần được kiểm tra để bảo đảm tên đề tài, tên người thực hiện, mã số sinh viên, giảng viên hướng dẫn, khoa và trường thống nhất.

#### Nội dung sau khi cập nhật

Đề tài được trình bày thống nhất với tên tiếng Việt “ShrimpMate – Hệ thống phần mềm quản lý và cảnh báo tự động cho hệ thống cho tôm ăn thông minh sử dụng IoT và AI” và tên tiếng Anh “ShrimpMate – Smart Shrimp Feeding Management and Automated Alert System Using IoT and AI”. Thông tin trên trang bìa, trang phụ, trang ký, Abstract, mục lục và các phần giới thiệu phải sử dụng cùng một cách viết tên đề tài. Ngày tháng “TP. HỒ CHÍ MINH, THÁNG 12 NĂM 2026” chỉ được hiển thị một lần tại đúng vị trí theo mẫu của khoa; cần xóa các dòng bị lặp do sao chép hoặc do trường trong Word. Họ tên sinh viên, mã số, tên giảng viên hướng dẫn, tên trường và tên khoa phải được kiểm tra lại trước khi cập nhật mục lục và dàn trang cuối cùng.

### 1.2. Abstract và tóm tắt tiếng Việt

#### Mục cần sửa

Sửa mục ABSTRACT khoảng trang 59–63 và bổ sung mục Tóm tắt tiếng Việt ở phần đầu tài liệu nếu mẫu luận văn của khoa yêu cầu.

#### Nội dung trước khi sửa

Abstract hiện tại trình bày bối cảnh nuôi tôm, chi phí thức ăn, các vấn đề môi trường và một hệ thống sử dụng IoT và AI. Tuy nhiên, phần mô tả công nghệ còn dễ khiến người đọc hiểu rằng hệ thống đã triển khai camera, nhận diện hành vi ăn, nhiều mô hình dự báo, phát hiện bất thường và thông báo đẩy Firebase. Một số nhận định về tỷ lệ chi phí, hiệu quả kinh tế và tổn thất thực tế cũng chưa có nguồn khảo sát hoặc tài liệu độc lập trong repository. File hiện chỉ thấy Abstract tiếng Anh, chưa có phần tóm tắt tiếng Việt tương ứng.

#### Nội dung sau khi cập nhật

ShrimpMate là hệ thống phần mềm hỗ trợ quản lý cho ăn và giám sát điều kiện nuôi tôm, được xây dựng với backend NestJS/TypeScript và một dịch vụ AI riêng sử dụng FastAPI. Backend cung cấp các chức năng quản lý tài khoản theo vai trò, trang trại, ao nuôi, vụ nuôi, thiết bị, lịch cho ăn, nhật ký cho ăn, dữ liệu telemetry, quy tắc an toàn, cảnh báo và cập nhật thời gian thực. Dữ liệu nghiệp vụ được lưu trong PostgreSQL thông qua TypeORM, thiết bị IoT trao đổi dữ liệu và nhận lệnh qua MQTT, còn backend gọi dịch vụ AI qua HTTP. Dịch vụ AI sử dụng mô hình XGBoost Regressor để dự đoán lượng thức ăn dựa trên bảy đặc trưng gồm DOC, khối lượng tôm trung bình, DO tối thiểu, biến thiên TAN, lượng mưa buổi sáng, lượng thức ăn của cữ trước và lượng nước thay. Kết quả dự đoán đi kèm đóng góp của các đặc trưng theo TreeSHAP để hỗ trợ giải thích mô hình. Khi dịch vụ AI không phản hồi hoặc xảy ra timeout, backend sử dụng heuristic fallback và tiếp tục đưa kết quả qua safety-rule engine trước khi tạo khuyến nghị. Repository AI có tập dữ liệu CSV 4.000 dòng được sinh bằng các quy tắc mô phỏng và có metadata đánh giá trên tập holdout; các kết quả này chỉ phản ánh dữ liệu tổng hợp, không phải kết quả đo trực tiếp tại trang trại. Hệ thống trong phạm vi hiện tại không khẳng định đã triển khai camera, nhận diện hình ảnh, FIS, Firebase Cloud Messaging hoặc các mô hình LightGBM, LSTM và Isolation Forest.

## Phần 2. Chương 1 Giới thiệu

### 2.1. Mục 1.2 Mục tiêu đề tài và mục 1.2.2 Mục tiêu cụ thể

#### Mục cần sửa

Sửa mục 1.2 và 1.2.2 khoảng trang 107–118.

#### Nội dung trước khi sửa

Mục tiêu hiện tại khẳng định toàn bộ các mục tiêu sẽ được hiện thực hóa trong các chương tiếp theo, đồng thời liệt kê camera, nhận diện hành vi ăn, dự báo bằng LightGBM/LSTM, ước tính sinh khối bằng XGBoost, phát hiện bất thường bằng Isolation Forest và thông báo FCM. Cách trình bày này vượt quá phạm vi source hiện tại và không phù hợp với việc Chương 4 và Chương 5 trong file DOCX còn chưa có nội dung đầy đủ.

#### Nội dung sau khi cập nhật

Mục tiêu của đề tài là xây dựng một hệ thống phần mềm hỗ trợ quản lý hoạt động cho ăn và giám sát điều kiện nuôi tôm dựa trên dữ liệu IoT và mô hình học máy. Hệ thống tập trung vào việc quản lý người dùng, trang trại, ao nuôi, vụ nuôi và thiết bị; tiếp nhận dữ liệu telemetry; lưu trữ lịch sử cho ăn; hỗ trợ điều khiển thiết bị qua MQTT; dự đoán nhu cầu thức ăn bằng một dịch vụ AI độc lập; cung cấp thông tin đóng góp của các đặc trưng trong dự đoán; sử dụng heuristic fallback khi dịch vụ AI không sẵn sàng; và kiểm tra các quy tắc an toàn trước khi tạo hoặc thực hiện khuyến nghị. Trong phạm vi của luận văn, mô hình XGBoost được sử dụng cho bài toán hồi quy lượng thức ăn, còn TreeSHAP được sử dụng để biểu diễn đóng góp đặc trưng của mô hình. Các mục tiêu được đánh giá trong phạm vi prototype, mã nguồn hiện có, các kiểm thử được thực hiện và tập dữ liệu mô phỏng đi kèm; luận văn không khẳng định hiệu quả kinh tế hoặc hiệu quả nuôi tôm thực tế nếu chưa có dữ liệu thực địa và phương pháp đo độc lập.

### 2.2. Mục 1.3 Phạm vi đề tài

#### Mục cần sửa

Sửa mục 1.3 khoảng trang 119–122.

#### Nội dung trước khi sửa

Phạm vi hiện tại bao gồm camera sàng ăn, thị giác máy tính, nhiều mô hình dự báo, phát hiện bất thường, FIS và thông báo FCM. Các nội dung này được trình bày gần như là một phần của hệ thống đã xây dựng, trong khi source hiện tại không cung cấp đầy đủ mã nguồn hoặc bằng chứng triển khai tương ứng.

#### Nội dung sau khi cập nhật

Phạm vi của đề tài bao gồm backend quản lý tài khoản, vai trò, trang trại, ao nuôi, vụ nuôi, thiết bị, dữ liệu telemetry, lịch cho ăn, nhật ký cho ăn, quy tắc an toàn và cảnh báo. Backend NestJS giao tiếp với thiết bị IoT thông qua MQTT, lưu dữ liệu nghiệp vụ trong PostgreSQL và cung cấp các API phục vụ ứng dụng client. Dịch vụ AI được triển khai riêng bằng FastAPI và được backend gọi qua HTTP để dự đoán lượng thức ăn bằng XGBoost. Khi dịch vụ AI không khả dụng, backend có cơ chế heuristic fallback trước khi chuyển kết quả qua safety-rule engine. Phạm vi hiện tại chưa bao gồm hệ thống camera, nhận diện hình ảnh, FIS, Firebase Cloud Messaging, LightGBM, LSTM hoặc Isolation Forest như các chức năng đã triển khai. Các chức năng đó chỉ có thể được xem là hướng nghiên cứu sau này nếu được trình bày trong phần hạn chế và hướng phát triển, không được mô tả là kết quả hiện tại của đề tài.

### 2.3. Mục 1.4.2.3 Phương pháp xây dựng và tích hợp mô hình AI

#### Mục cần sửa

Sửa mục 1.4.2.3 khoảng trang 152–155.

#### Nội dung trước khi sửa

Nội dung hiện tại mô tả một hệ thống AI đa mô hình gồm nhận diện hình ảnh, dự báo bằng LightGBM/LSTM, XGBoost cho sinh khối và Isolation Forest. Một số câu mô tả Python được gọi trực tiếp hoặc chạy chung với backend NestJS, không phù hợp với cấu trúc repository AI hiện tại.

#### Nội dung sau khi cập nhật

Mô hình AI được xây dựng và tích hợp theo kiến trúc dịch vụ độc lập. Backend NestJS chuẩn bị request dự đoán gồm DOC, khối lượng tôm trung bình, DO tối thiểu, biến thiên TAN, lượng mưa buổi sáng, lượng thức ăn của cữ trước và lượng nước thay, sau đó gửi request qua HTTP đến endpoint `POST /ai/predict-feed-demand` của dịch vụ FastAPI. Dịch vụ AI sử dụng XGBoost Regressor để dự đoán lượng thức ăn và trả về kết quả dự đoán cùng các đóng góp đặc trưng theo TreeSHAP. Backend nhận kết quả, lưu snapshot đầu vào và kết quả dự đoán khi phù hợp, sau đó áp dụng safety-rule engine để kiểm tra các điều kiện về dữ liệu cảm biến và môi trường. Nếu request đến AI service bị timeout hoặc service không khả dụng, backend sử dụng lượng thức ăn thực tế của cữ hoàn tất gần nhất làm cơ sở và áp dụng heuristic fallback theo các tín hiệu môi trường được lập trình. Vì FastAPI chạy như một service riêng, quá trình tích hợp có độ trễ giao tiếp HTTP và không được mô tả là Python chạy trực tiếp trong cùng tiến trình với NestJS.

### 2.4. Mục 1.4.2.4 Phương pháp kiểm thử và đánh giá

#### Mục cần sửa

Sửa mục 1.4.2.4 khoảng trang 156–162.

#### Nội dung trước khi sửa

Phần phương pháp hiện tại liệt kê Unit Test, Integration Test, System Test, Stress Test và các chỉ số F1, Precision, Recall, MAE, MAPE, RMSE như thể toàn bộ đã được thực hiện. Tuy nhiên bài toán XGBoost trong repository là hồi quy lượng thức ăn, còn `test_client.py` chỉ là script kiểm tra HTTP.

#### Nội dung sau khi cập nhật

Việc kiểm thử và đánh giá được chia thành ba phạm vi. Thứ nhất, backend được kiểm tra theo các nhóm chức năng chính gồm xác thực và phân quyền, quản lý trang trại và ao nuôi, quản lý thiết bị, tiếp nhận telemetry, nhật ký cho ăn, safety-rule và các API dự đoán. Thứ hai, dịch vụ AI được kiểm tra bằng endpoint health và endpoint prediction; script `test_client.py` được xem là smoke test hoặc integration check qua HTTP, không phải một pytest suite. Thứ ba, mô hình XGBoost được đánh giá bằng script huấn luyện trên tập CSV 4.000 dòng được sinh theo các quy tắc mô phỏng, chia dữ liệu theo tỷ lệ 80/20 với `random_state=42`. Các metric phù hợp với bài toán hồi quy gồm MAE, RMSE, MAPE và R². Không sử dụng F1, Precision hoặc Recall nếu không có một bài toán phân loại độc lập. Các kết quả chưa có log, test report hoặc dữ liệu đo phải được trình bày là kế hoạch hoặc giới hạn, không được viết như kết quả đã hoàn thành.

### 2.5. Mục 1.6 Cấu trúc bài báo cáo

#### Mục cần sửa

Sửa mục 1.6 khoảng trang 166–173.

#### Nội dung trước khi sửa

Mô tả Chương 2 và Chương 4 hiện liệt kê camera, YOLO/MobileNetV3, LightGBM/LSTM, XGBoost sinh khối và Isolation Forest. Phần mô tả cấu trúc cũng chưa phản ánh việc Chương 4–7 của bản DOCX hiện đang thiếu nội dung.

#### Nội dung sau khi cập nhật

Chương 1 trình bày bối cảnh, mục tiêu, phạm vi, phương pháp thực hiện, ý nghĩa và cấu trúc của đề tài. Chương 2 trình bày cơ sở về hệ thống IoT, MQTT, kiến trúc modular monolith, dịch vụ AI FastAPI, NestJS, PostgreSQL, Redis, Socket.IO, XGBoost và TreeSHAP. Chương 3 trình bày kết quả khảo sát, yêu cầu chức năng và phi chức năng, nhóm người dùng, use case, kiến trúc hệ thống, thiết kế API và thiết kế cơ sở dữ liệu. Chương 4 trình bày quá trình cài đặt và triển khai backend NestJS, AI service FastAPI, thiết bị IoT và các kênh thông báo trong phạm vi có bằng chứng. Chương 5 trình bày kế hoạch kiểm thử, kết quả kiểm thử và giới hạn của việc đánh giá mô hình. Chương 6 trình bày kế hoạch khởi nghiệp, thị trường, chi phí và mô hình kinh doanh dựa trên các giả định có nguồn. Chương 7 tổng kết kết quả, nêu hạn chế và đề xuất hướng phát triển.

## Phần 3. Chương 2 Cơ sở lý thuyết và công nghệ liên quan

### 3.1. Mục 2.1.2 Kiến trúc Monolith và kiến trúc tích hợp AI

#### Mục cần sửa

Sửa mục 2.1.2 khoảng trang 177–183 và các sơ đồ kiến trúc liên quan.

#### Nội dung trước khi sửa

Tài liệu hiện tại gọi hệ thống là Monolith và mô tả AI như một phần chạy bên trong backend hoặc được tích hợp trực tiếp bằng Python. Ở những đoạn khác, tài liệu lại dùng khái niệm microservice và AI đa mô hình, làm cho kiến trúc tổng thể không thống nhất.

#### Nội dung sau khi cập nhật

Hệ thống sử dụng kiến trúc modular monolith kết hợp với một AI microservice độc lập. Backend NestJS là ứng dụng chính, được tổ chức thành các module nghiệp vụ như xác thực, người dùng, trang trại, ao nuôi, thiết bị, telemetry, cho ăn, quy tắc an toàn và thông báo. Các module này chạy trong cùng ứng dụng backend nhưng được phân tách về controller, service, guard và lớp truy cập dữ liệu. Dịch vụ AI FastAPI chạy ở một tiến trình riêng và cung cấp các endpoint `GET /health` và `POST /ai/predict-feed-demand`. Backend gọi dịch vụ AI qua HTTP bằng URL cấu hình, nhận kết quả dự đoán và áp dụng safety-rule engine trước khi tạo khuyến nghị hoặc phát lệnh. Thiết bị IoT giao tiếp với backend thông qua MQTT, còn PostgreSQL được sử dụng để lưu dữ liệu nghiệp vụ. Vì backend và AI service là hai tiến trình riêng, hệ thống có thêm độ trễ và khả năng lỗi khi giao tiếp giữa các service; do đó không được mô tả là AI chạy trong cùng tiến trình NestJS hoặc loại bỏ hoàn toàn độ trễ mạng.

### 3.2. Mục 2.2 và mục 2.3 về ngôn ngữ, framework

#### Mục cần sửa

Sửa mục 2.2 khoảng trang 184–190 và mục 2.3 khoảng trang 191–200.

#### Nội dung trước khi sửa

TypeScript hiện được mô tả chủ yếu là ngôn ngữ cho giao diện, trong khi vai trò của TypeScript trong NestJS chưa được nói rõ. Python được mô tả như một phần AI được gọi trực tiếp trong backend. Mục về NestJS và mục về tích hợp AI chưa phân biệt backend với AI service độc lập.

#### Nội dung sau khi cập nhật

TypeScript là ngôn ngữ chính được sử dụng để xây dựng backend NestJS và có thể được sử dụng cho các ứng dụng client nếu repository giao diện tương ứng được cung cấp. NestJS cung cấp cấu trúc module, controller, service, guard, interceptor và cơ chế dependency injection để tổ chức các chức năng nghiệp vụ của backend. PostgreSQL được truy cập thông qua TypeORM và các entity/migration tương ứng. Python được sử dụng trong repository AI để xây dựng dịch vụ FastAPI, nạp mô hình XGBoost, xử lý request dự đoán và thực hiện các script huấn luyện hoặc đánh giá. AI service không phải là một module Python chạy trực tiếp trong NestJS; backend chỉ tích hợp với service này thông qua HTTP. Cách mô tả này giúp phân biệt rõ ngôn ngữ dùng cho backend, ngôn ngữ dùng cho AI service và giao thức kết nối giữa hai thành phần.

### 3.3. Mục 2.4.3–2.4.7 về công nghệ AI và thông báo

#### Mục cần sửa

Sửa các mục 2.4.3 đến 2.4.7 khoảng trang 206–252.

#### Nội dung trước khi sửa

Các mục hiện tại lần lượt trình bày Firebase Cloud Messaging, nhận diện hoạt động ăn bằng YOLO và MobileNetV3, dự báo bằng LightGBM/LSTM, XGBoost cho ước tính sinh khối và Isolation Forest. Những nội dung này không khớp với source AI hiện có.

#### Nội dung sau khi cập nhật

Trong phạm vi hiện tại, dịch vụ AI của ShrimpMate sử dụng XGBoost Regressor cho bài toán dự đoán lượng thức ăn. Mô hình nhận bảy đặc trưng đầu vào gồm DOC, khối lượng tôm trung bình, DO tối thiểu, biến thiên TAN, lượng mưa buổi sáng, lượng thức ăn của cữ trước và lượng nước thay. Kết quả dự đoán được trả về cùng các đóng góp đặc trưng theo TreeSHAP để cho biết từng đầu vào đóng góp như thế nào vào giá trị dự đoán của mô hình. TreeSHAP chỉ mô tả đóng góp của đặc trưng trong mô hình, không chứng minh quan hệ nhân quả giữa điều kiện môi trường và lượng thức ăn. Khi dịch vụ AI không sẵn sàng, backend sử dụng heuristic fallback và tiếp tục kiểm tra safety-rule. Các mô hình LightGBM, LSTM, Isolation Forest, các mô hình thị giác máy tính, FIS và Firebase Cloud Messaging không được trình bày là công nghệ đã triển khai trong phiên bản hệ thống này. Nếu cần đề cập, các nội dung đó phải được chuyển sang phần giới hạn hoặc hướng phát triển và phải được diễn đạt như công việc tương lai.

## Phần 4. Chương 3 Phân tích yêu cầu và thiết kế hệ thống

### 4.1. Mục 3.2.1 Quy tắc nghiệp vụ và mục 3.2.3 Yêu cầu phi chức năng

#### Mục cần sửa

Sửa mục 3.2.1 khoảng trang 275–283 và các bảng yêu cầu phi chức năng liên quan.

#### Nội dung trước khi sửa

Tài liệu hiện tại dùng FIS để quyết định dừng cho ăn, mô tả FCM là kênh cảnh báo quan trọng và viết các yêu cầu như API phản hồi dưới 3 giây, cảnh báo critical dưới 5 giây, uptime 24/7 hoặc lưu dữ liệu nhiều tháng như thể đã đo và đạt được.

#### Nội dung sau khi cập nhật

Các quy tắc an toàn của hệ thống được xử lý bởi safety-rule engine dựa trên telemetry, trạng thái dữ liệu và kết quả dự đoán. Khi không có telemetry hoặc telemetry đã quá cũ, hệ thống có thể chặn thao tác tự động hoặc chuyển sang trạng thái cần xử lý thủ công theo logic được cài đặt. Khi dịch vụ AI không phản hồi, backend sử dụng heuristic fallback dựa trên lượng thức ăn thực tế gần nhất và các tín hiệu môi trường được hỗ trợ. Các ngưỡng trong fallback và các ngưỡng trong seed safety rule có thể khác nhau, vì vậy cần ghi rõ nguồn và phạm vi của từng ngưỡng, không gộp chúng thành một bộ quy tắc duy nhất. Hệ thống sử dụng Socket.IO cho cập nhật realtime; email SMTP và SMS eSMS chỉ được sử dụng khi cấu hình và provider tương ứng sẵn sàng, không sử dụng Firebase Cloud Messaging trong phạm vi hiện tại. Các giá trị như thời gian phản hồi dưới 5 giây, uptime 24/7, thời gian lưu trữ hoặc độ ổn định ngoài thực tế phải được xem là yêu cầu hoặc mục tiêu nếu chưa có môi trường đo, phương pháp đo và kết quả kiểm thử kèm theo.

### 4.2. Mục 3.2.2, mục 3.3.1 và UC001–UC018 về vai trò và chức năng

#### Mục cần sửa

Sửa mục 3.2.2 khoảng trang 284–310, mục 3.3.1 khoảng trang 322–326 và bảng use case UC001–UC018 khoảng trang 327–406.

#### Nội dung trước khi sửa

Tài liệu dùng vai trò `operator` trong khi enum backend hiện tại là `admin`, `manager` và `farmer`. UC001 có chỗ được mô tả như đăng ký hoặc cho Farmer tự đăng ký, trong khi endpoint đăng ký hiện có tạo Manager. Bảng use case cũng thiếu nhiều luồng có trong controller như tạo farmer, phân công farmer, safety evaluate, predict-feed, forecast-biomass heuristic, safety rules, refresh/logout và các chức năng overview. Một số mô tả điều khiển feeder bằng HTTP dù lệnh thực tế đi qua MQTT.

#### Nội dung sau khi cập nhật

Hệ thống sử dụng ba vai trò chính gồm Admin, Manager và Farmer. UC001 được xác định là use case đăng nhập bằng JWT, không phải use case Farmer tự đăng ký. Endpoint đăng ký công khai tạo tài khoản Manager theo luồng hiện có; tài khoản Farmer được Manager hoặc Admin tạo và được phân công trong phạm vi farm hoặc pond thông qua `farmer_assignments`. Bảng use case cần được đồng bộ với controller và service thực tế, bao gồm đăng ký Manager, đăng nhập, refresh và logout, quản lý farmer, phân công farmer, quản lý farm và pond, đăng ký hoặc claim thiết bị, quản lý telemetry, tạo lịch và nhật ký cho ăn, đánh giá safety rule, dự đoán lượng thức ăn, forecast-biomass dạng heuristic, predicted trends, CRUD safety rules, các trang tổng quan và kiểm tra feeder. Chức năng điều khiển feeder phải được mô tả là gửi lệnh qua MQTT; không tạo thêm route HTTP như `/devices/:id/quick-feed` hoặc `/feeder-command` nếu route đó không tồn tại trong controller. Actor của từng use case phải được kiểm tra lại theo decorator và guard trong source, không chỉ dựa trên tên gọi trong bản thiết kế cũ.

### 4.3. Mục 3.3.3 Kiến trúc hệ thống và các sơ đồ

#### Mục cần sửa

Sửa mục 3.3.3 khoảng trang 407–414, các sơ đồ kiến trúc, sơ đồ luồng dữ liệu và caption hình.

#### Nội dung trước khi sửa

Các sơ đồ hiện tại có thể còn camera dưới nước, Vision module, YOLO/MobileNetV3, FIS, Isolation Forest, FCM và AI đa mô hình. Một số sơ đồ gộp client, firmware và AI model vào hệ thống đã triển khai dù các thành phần này chưa được chứng minh bằng repository đang đối chiếu.

#### Nội dung sau khi cập nhật

Kiến trúc hệ thống gồm các client gọi vào backend NestJS; backend được tổ chức theo các module nghiệp vụ và kết nối đến PostgreSQL thông qua TypeORM. Thiết bị IoT gồm feeder, sensor node hoặc edge gateway trao đổi telemetry và lệnh điều khiển với hệ thống thông qua MQTT. Backend gọi dịch vụ AI FastAPI riêng qua HTTP để dự đoán lượng thức ăn, nhận kết quả cùng đóng góp đặc trưng TreeSHAP và áp dụng safety-rule engine trước khi lưu hoặc phát hành khuyến nghị. Socket.IO được sử dụng cho cập nhật realtime, còn email hoặc SMS là các kênh tùy cấu hình. Sơ đồ phải phân biệt thành phần thuộc backend, AI service, thiết bị và hệ thống bên ngoài; không đưa camera, luồng ảnh/video, YOLO, MobileNetV3, FIS, FCM hoặc các module chưa có mã nguồn vào kiến trúc hiện trạng. Sau khi sửa sơ đồ, cần cập nhật caption, số thứ tự hình, mục lục hình và tất cả các đoạn văn dẫn chiếu đến hình.

### 4.4. Mục 3.3.4 Kiến trúc lưu trữ và ERD

#### Mục cần sửa

Sửa mục 3.3.4 khoảng trang 415–431, hình ERD và phần mô tả bảng khoảng trang 421–427.

#### Nội dung trước khi sửa

ERD hiện tại còn `user_pond_assignments` dù bảng này đã bị migration sau loại bỏ, còn loại thiết bị `camera` và bảng `camera_fis_logs` dù enum thiết bị không có camera. Telemetry chưa thể hiện đầy đủ TAN và trạng thái buffered. Bảng `ai_recommendations` được mô tả như thể AI trả appetite, biomass và anomaly score, trong khi luồng hiện tại lưu prediction lượng thức ăn và snapshot đầu vào.

#### Nội dung sau khi cập nhật

ERD phải được cập nhật theo entity và migration mới nhất của backend. Quan hệ phân công người nuôi sử dụng `farmer_assignments`; không sử dụng `user_pond_assignments` nếu bảng này đã bị drop. Loại thiết bị trong hệ thống gồm `feeder`, `sensor_node` và `edge_gateway`, không thêm `camera` nếu enum và migration không hỗ trợ loại thiết bị này. Bản ghi telemetry cần thể hiện các trường môi trường mà backend thực sự nhận và lưu, gồm pH, DO, nhiệt độ, độ mặn, NH3, TAN, độ đục, dữ liệu thô và trạng thái buffered nếu có trong entity hoặc payload. Bảng AI recommendation cần mô tả lượng thức ăn dự đoán, tên và phiên bản mô hình, snapshot bảy đặc trưng, đóng góp đặc trưng, quyết định và lý do safety cùng trạng thái xử lý. Các trường appetite, biomass, spread rate hoặc confidence chỉ được mô tả theo giá trị thực tế trong entity; không được suy ra rằng chúng luôn là đầu ra của AI. Chức năng forecast-biomass phải được chú thích là heuristic riêng nếu source đang tính theo công thức, không được gộp vào kết quả XGBoost feed-demand.

## Phần 5. Chương 4 Cài đặt và triển khai hệ thống

### 5.1. Các mục 4.1–4.4 cần bổ sung mới

#### Mục cần sửa

Viết mới toàn bộ Chương 4 từ tiêu đề Chương 4 khoảng trang 432, gồm kiến trúc triển khai, backend, AI service, thiết bị IoT, MQTT và thông báo.

#### Nội dung trước khi sửa

Trong file DOCX hiện tại, Chương 4 gần như chỉ có tiêu đề. Tuy nhiên các chương trước đã mô tả nhiều chức năng như firmware ESP32, AI đa mô hình, FCM, camera và kiểm thử như thể chúng đã được cài đặt đầy đủ.

#### Nội dung sau khi cập nhật

Hệ thống được cài đặt theo mô hình backend NestJS kết hợp với dịch vụ AI FastAPI chạy riêng. Backend NestJS đảm nhiệm xác thực, phân quyền, quản lý người dùng, farm, pond, vụ nuôi, thiết bị, telemetry, lịch cho ăn, nhật ký cho ăn, safety rule và thông báo. PostgreSQL được sử dụng để lưu dữ liệu nghiệp vụ thông qua TypeORM và migration. Các thiết bị IoT trao đổi telemetry và nhận lệnh điều khiển qua MQTT. Khi người dùng yêu cầu dự đoán lượng thức ăn, backend xây dựng request gồm bảy đặc trưng, gọi endpoint `POST /ai/predict-feed-demand` của AI service và nhận về lượng thức ăn dự đoán cùng thông tin giải thích. Nếu AI service không phản hồi trong thời gian chờ, backend chuyển sang heuristic fallback và vẫn kiểm tra kết quả qua safety-rule engine. Socket.IO phục vụ cập nhật realtime; email SMTP và SMS eSMS chỉ được sử dụng khi cấu hình tương ứng có sẵn. Những nội dung như camera, xử lý ảnh, YOLO, FCM hoặc các mô hình AI không có trong repository không được mô tả là thành phần đã cài đặt.

## Phần 6. Chương 5 Kiểm thử và đánh giá hệ thống

### 6.1. Các mục 5.1–5.4 cần bổ sung mới

#### Mục cần sửa

Viết mới toàn bộ Chương 5 từ tiêu đề Chương 5 khoảng trang 434, gồm kế hoạch kiểm thử, kiểm thử backend, kiểm thử AI và đánh giá safety.

#### Nội dung trước khi sửa

Chương 5 hiện gần như chỉ có tiêu đề. Ở các phần trước, tài liệu lại nêu nhiều loại kiểm thử và nhiều chỉ số như MAE, MAPE, RMSE, F1, Precision và Recall như thể đã có báo cáo kết quả đầy đủ.

#### Nội dung sau khi cập nhật

Phần kiểm thử của hệ thống cần phân biệt giữa kiểm thử chức năng, kiểm tra tích hợp và đánh giá mô hình. Kiểm thử chức năng backend tập trung vào xác thực, phân quyền, quản lý farm và pond, đăng ký thiết bị, tiếp nhận telemetry, nhật ký cho ăn, safety rule và các endpoint dự đoán. Kiểm tra tích hợp AI sử dụng endpoint health và endpoint prediction; script `test_client.py` được mô tả là smoke test hoặc HTTP integration check, không gọi là bộ pytest nếu repository không cung cấp pytest suite tương ứng. Mô hình XGBoost được đánh giá trên tập CSV 4.000 dòng được sinh bằng các quy tắc mô phỏng, trong đó dữ liệu được chia thành 3.200 dòng huấn luyện và 800 dòng kiểm tra theo tỷ lệ 80/20 với `random_state=42`. Các chỉ số MAE, RMSE, MAPE và R² nếu được sử dụng phải ghi rõ là kết quả trên dữ liệu tổng hợp; latency 0,45 ms trong metadata chỉ là trung bình của 100 lần dự đoán một mẫu trong tiến trình model, không phải thời gian đáp ứng đầu-cuối của API. Việc đánh giá safety cần kiểm tra các trường hợp thiếu telemetry, telemetry cũ, AI timeout, DO thấp, mưa lớn, biến thiên TAN và trạng thái block/manual. Những kết quả chưa có log hoặc báo cáo kiểm thử phải được ghi là chưa xác minh.

## Phần 7. Chương 6 Kế hoạch khởi nghiệp

### 7.1. Các mục 6.1–6.4 cần bổ sung mới

#### Mục cần sửa

Viết mới Chương 6 từ tiêu đề Chương 6 khoảng trang 435, gồm khách hàng, thị trường, giá trị sản phẩm, mô hình kinh doanh, BOM, chi phí và kế hoạch vận hành.

#### Nội dung trước khi sửa

Chương 6 hiện chưa có nội dung hoàn chỉnh. Một số claim trong bản đối chiếu cũ so sánh giá ShrimpMate khoảng 9.000.000 VNĐ với tủ IPC 55.000.000 VNĐ, hoặc nói chi phí bằng 16% hay bằng 1/6 hệ thống công nghiệp nhưng chưa có báo giá độc lập và chưa nêu rõ cách tính.

#### Nội dung sau khi cập nhật

Kế hoạch khởi nghiệp của ShrimpMate cần được trình bày dựa trên khách hàng mục tiêu, vấn đề cần giải quyết, giá trị sản phẩm, mô hình doanh thu, chi phí triển khai và rủi ro thương mại hóa. Các khoản chi phí phần cứng như ESP32, relay, cảm biến, nguồn và tủ composite có thể được trình bày trong BOM nếu có nguồn báo giá và ngày tham khảo. Giá BOM chỉ được dùng để ước tính chi phí prototype hoặc một cấu hình triển khai cụ thể; không được dùng để kết luận hệ thống rẻ bằng một phần sáu tủ công nghiệp hoặc thấp hơn một hệ thống PLC/IPC nếu chưa có báo giá so sánh cùng phạm vi. Các số liệu về thị trường, quy mô khách hàng, mức tiết kiệm, thời gian hoàn vốn và doanh thu cần được ghi rõ là số liệu nguồn ngoài hoặc giả định phân tích. Nếu chưa có khảo sát hoặc báo giá đáng tin cậy, nội dung phải dùng cách diễn đạt “ước tính”, “giả định” và “cần được xác minh trong giai đoạn thử nghiệm thương mại”.

## Phần 8. Chương 7 Kết luận và hướng phát triển

### 8.1. Các mục 7.1–7.3 cần bổ sung mới

#### Mục cần sửa

Viết mới Chương 7 từ tiêu đề Chương 7 khoảng trang 438, gồm kết quả đạt được, hạn chế và hướng phát triển.

#### Nội dung trước khi sửa

Chương 7 hiện chưa có nội dung hoàn chỉnh. Các bản mô tả trước đây có nguy cơ khẳng định camera, FIS, FCM, YOLO/MobileNetV3 và nhiều mô hình AI là kết quả đã đạt được hoặc đề xuất dựa trên một bản DOCX khác.

#### Nội dung sau khi cập nhật

Trong phạm vi luận văn, ShrimpMate đã được định hướng và hiện thực hóa ở mức prototype với backend NestJS tổ chức theo module, cơ chế xác thực và phân quyền, quản lý farm, pond, thiết bị và dữ liệu telemetry, giao tiếp MQTT, lưu trữ PostgreSQL, dịch vụ AI FastAPI sử dụng XGBoost, giải thích đóng góp đặc trưng bằng TreeSHAP, heuristic fallback và safety-rule engine. Kết quả đánh giá mô hình hiện có được tạo trên tập dữ liệu mô phỏng nên chưa đủ để kết luận về độ chính xác hoặc hiệu quả của hệ thống tại trang trại. Hệ thống còn phụ thuộc vào chất lượng và độ mới của telemetry, khả năng kết nối giữa backend và AI service, cấu hình MQTT, provider email/SMS và các thành phần triển khai ngoài repository. Phiên bản hiện tại chưa chứng minh camera, nhận diện hình ảnh, FIS, FCM, LightGBM, LSTM hoặc Isolation Forest đã được triển khai. Hướng phát triển có thể tập trung vào thu thập dữ liệu thực địa, hiệu chỉnh và giám sát drift của mô hình, bổ sung kiểm thử triển khai, hoàn thiện dashboard, giám sát thiết bị, cải thiện khả năng chịu lỗi của AI service và nghiên cứu các mô hình thị giác máy tính hoặc phát hiện bất thường nếu có dữ liệu và source tương ứng. Những nội dung này phải được trình bày là kế hoạch tương lai, không phải chức năng đã hoàn thành.

## Phần 9. Tài liệu tham khảo, phụ lục và kiểm tra cuối

### 9.1. Tài liệu tham khảo và phụ lục

#### Mục cần sửa

Bổ sung phần Tài liệu tham khảo, Phụ lục A/B và kết quả kiểm tra đạo văn ở cuối file DOCX, hiện đang trống hoặc mới có tiêu đề.

#### Nội dung trước khi sửa

File DOCX có dẫn chiếu đến Phụ lục A/B nhưng phần phụ lục chưa có nội dung. Danh mục tài liệu tham khảo và citation cần được rà soát lại sau khi loại bỏ các mô tả camera, YOLO, MobileNetV3, FIS, FCM, LightGBM, LSTM và Isolation Forest.

#### Nội dung sau khi cập nhật

Tài liệu tham khảo cần bao gồm các nguồn thực sự được sử dụng trong luận văn, chẳng hạn tài liệu chính thức của NestJS, FastAPI, XGBoost, TreeSHAP, MQTT, PostgreSQL, TypeORM, JWT và Socket.IO, cùng các tài liệu nền tảng hoặc tiêu chuẩn đã được trích dẫn trong phần lý thuyết. Các citation chỉ phục vụ cho công nghệ đã bị xóa phải được loại bỏ hoặc thay thế bằng nguồn phù hợp. Phụ lục có thể trình bày danh sách API, schema request/response, mẫu payload telemetry, bảng role và permission, kết quả kiểm thử, cấu hình môi trường ở mức không chứa bí mật và ảnh giao diện. Không đưa password, token, secret, khóa API hoặc thông tin triển khai nhạy cảm vào luận văn. Sau khi hoàn tất, cần cập nhật mục lục, danh mục hình, danh mục bảng, số thứ tự caption, tham chiếu chéo, danh sách từ viết tắt và kiểm tra lại toàn bộ bố cục Word.

### 9.2. Kiểm tra lần cuối trước khi nộp

#### Mục cần sửa

Rà soát toàn bộ file DOCX sau khi đã dán các đoạn cập nhật ở trên.

#### Nội dung trước khi sửa

Các nội dung trong DOCX hiện chưa đồng bộ giữa phần mục tiêu, kiến trúc, AI, use case, ERD, Chương 4–7 và phần kết luận. Một số thuật ngữ cũ vẫn có thể xuất hiện trong bảng, hình, SmartArt, textbox hoặc caption dù đã được xóa khỏi phần văn bản chính.

#### Nội dung sau khi cập nhật

Sau khi dán các đoạn cập nhật, cần rà soát toàn bộ nội dung văn bản và thành phần phi văn bản trong DOCX bằng các cụm tìm kiếm `camera`, `YOLO`, `YOLO11`, `MobileNet`, `Vision`, `FIS`, `FCM`, `LightGBM`, `LSTM`, `Isolation Forest`, `operator`, `user_pond_assignments`, `camera_fis_logs`, `16%`, `1/6` và `55.000.000`. Mỗi kết quả phải được xóa, thay thế hoặc chuyển đúng sang phần hạn chế và hướng phát triển. Cần kiểm tra lại các câu có cụm “đã triển khai”, “đã đánh giá”, “độ chính xác”, “dưới 50 ms”, “an toàn” và “tự động” để bảo đảm chúng có bằng chứng tương ứng. Cuối cùng, cập nhật các trường mục lục và caption, kiểm tra hình không bị cắt, bảng không bị tràn, tiêu đề không bị tách khỏi đoạn văn, ngày tháng không bị lặp và các đoạn sau cập nhật vẫn giữ đúng số thứ tự chương, mục, hình và bảng.
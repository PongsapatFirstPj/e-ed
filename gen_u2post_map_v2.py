import json

quiz_data = [
    {
        "q": "What does illustrate mean?",
        "a": "อธิบายด้วยตัวอย่าง"
    },
    {
        "q": "Arriving at work on time shows good ________.",
        "a": "work ethic"
    },
    {
        "q": "What is the meaning of cover?",
        "a": "ปก"
    },
    {
        "q": "What is the meaning of profile?",
        "a": "ประวัติส่วนตัว"
    },
    {
        "q": "An applicant says, \"I sometimes have difficulty speaking in front of a large audience.\" This is an example of a ________.",
        "a": "weakness"
    },
    {
        "q": "What does section mean?",
        "a": "ส่วน / หมวด"
    },
    {
        "q": "What does honor mean?",
        "a": "เกียรติ"
    },
    {
        "q": "A student makes a first version of his portfolio before correcting it. This first version is called a ________.",
        "a": "draft"
    },
    {
        "q": "What does appendix mean?",
        "a": "ภาคผนวก"
    },
    {
        "q": "A student puts certificates, photographs, and documents in a clear order in a portfolio. The student knows how to ________ the portfolio well.",
        "a": "organize"
    },
    {
        "q": "A student who creates a new and original design demonstrates that he or she is ________.",
        "a": "creative"
    },
    {
        "q": "What does recognition mean?",
        "a": "การยอมรับ"
    },
    {
        "q": "What is the meaning of evidence?",
        "a": "หลักฐาน"
    },
    {
        "q": "What does portfolio mean?",
        "a": "แฟ้มสะสมผลงาน"
    },
    {
        "q": "Which word means \"however\"?",
        "a": "however"
    },
    {
        "q": "A person who applies for a job is an ________.",
        "a": "applicant"
    },
    {
        "q": "What does demonstrate mean?",
        "a": "แสดงให้เห็น"
    },
    {
        "q": "If an applicant has experience that is connected to the job, the experience is ________.",
        "a": "relevant"
    },
    {
        "q": "Which word best describes a student who puts a lot of effort into completing assignments?",
        "a": "hard-working"
    },
    {
        "q": "An employee who completes assigned tasks and accepts the results of his or her actions is ________.",
        "a": "responsible"
    },
    {
        "q": "Which document usually contains a person's education, work experience, and skills when applying for a job?",
        "a": "resume / cv"
    },
    {
        "q": "What does index mean?",
        "a": "ดัชนี"
    },
    {
        "q": "The hotel ________ employs many workers and provides accommodation services.",
        "a": "industry"
    },
    {
        "q": "During a job interview, a group of people who evaluate the applicant is called a ________.",
        "a": "panel"
    },
    {
        "q": "What does table of contents mean?",
        "a": "สารบัญ"
    },
    {
        "q": "\"My ________ is to become a successful hotel manager.\"",
        "a": "career goal"
    },
    {
        "q": "During an interview, an applicant uses a portfolio to ________ his or her previous projects and achievements to the employer.",
        "a": "present"
    },
    {
        "q": "\"I want to ________ my ideas to the school project.\"",
        "a": "contribute"
    },
    {
        "q": "Before getting the job, the applicant needs to attend an ________.",
        "a": "interview"
    },
    {
        "q": "A student's polite communication and well-organized portfolio can create a good ________ on an employer.",
        "a": "impression"
    },
    {
        "q": "What does qualification mean?",
        "a": "คุณวุฒิ"
    },
    {
        "q": "An employee who always arrives at work at the correct time is ________.",
        "a": "punctual"
    },
    {
        "q": "What does conclude mean?",
        "a": "สรุป / ปิดท้าย"
    },
    {
        "q": "What does headline mean?",
        "a": "หัวข้อสำคัญ"
    },
    {
        "q": "What does compilation mean?",
        "a": "การรวบรวม"
    },
    {
        "q": "What does format mean?",
        "a": "รูปแบบ / การจัดรูปแบบ"
    },
    {
        "q": "What does recommendation mean?",
        "a": "คำแนะนำ / จดหมายแนะนำ"
    },
    {
        "q": "The purpose of a portfolio is to ________ a student's skills, achievements, and experiences.",
        "a": "represent"
    },
    {
        "q": "Which word means \"therefore\"?",
        "a": "therefore"
    },
    {
        "q": "Which phrase means \"for instance\"?",
        "a": "for instance"
    },
    {
        "q": "What does competition mean?",
        "a": "การแข่งขัน"
    },
    {
        "q": "What does layout mean?",
        "a": "รูปแบบ / การจัดวาง"
    },
    {
        "q": "Which phrase is used to introduce a conclusion?",
        "a": "in conclusion"
    },
    {
        "q": "What does committed mean?",
        "a": "มุ่งมั่น"
    },
    {
        "q": "What does diploma mean?",
        "a": "ประกาศนียบัตร"
    },
    {
        "q": "What does scholarship mean?",
        "a": "ทุนการศึกษา"
    },
    {
        "q": "What does education mean?",
        "a": "การศึกษา"
    },
    {
        "q": "What does project mean?",
        "a": "โครงการ"
    },
    {
        "q": "What does award mean?",
        "a": "รางวัล"
    },
    {
        "q": "Students usually gain practical experience during an ________.",
        "a": "internship"
    },
    {
        "q": "A good job provides an ________ for students to develop their skills",
        "a": "opportunity"
    },
    {
        "q": "What does medal mean?",
        "a": "เหรียญ"
    },
    {
        "q": "What does design mean?",
        "a": "การออกแบบ"
    },
    {
        "q": "Which word means \"aspiration\"?",
        "a": "aspiration"
    },
    {
        "q": "Which word means \"punctual\"?",
        "a": "punctual"
    },
    {
        "q": "After reviewing many applications, the company chose five students. These students were ________.",
        "a": "selected"
    },
    {
        "q": "What does preface mean?",
        "a": "คำนำ"
    },
    {
        "q": "Which word means \"transition\"?",
        "a": "transition"
    },
    {
        "q": "A short text under a photograph is called a ________.",
        "a": "caption"
    },
    {
        "q": "A person's regular occupation or type of work is called a ________.",
        "a": "profession"
    },
    {
        "q": "What does describe mean?",
        "a": "อธิบาย / บรรยาย"
    },
    {
        "q": "What does achievement mean?",
        "a": "ความสำเร็จ"
    },
    {
        "q": "What does activities mean?",
        "a": "กิจกรรม"
    },
    {
        "q": "An applicant says, \"I am good at communication and teamwork.\" These are examples of the applicant's ________.",
        "a": "strengths"
    },
    {
        "q": "What is a certificate?",
        "a": "เกียรติบัตร"
    },
    {
        "q": "Which word best describes a person who believes in his or her own abilities?",
        "a": "confident"
    },
    {
        "q": "An employer may consider an applicant's ________ to understand how he or she behaves and interacts with others.",
        "a": "personality"
    },
    {
        "q": "Which word best describes someone who behaves appropriately and has skills for a career?",
        "a": "professional"
    },
    {
        "q": "The word description means ________.",
        "a": "คำอธิบาย"
    },
    {
        "q": "Students who take part in a school activity ________ in the activity.",
        "a": "participate"
    },
    {
        "q": "A company that hires workers is called an ________.",
        "a": "employer"
    },
    {
        "q": "What does rank mean?",
        "a": "อันดับ"
    },
    {
        "q": "What does summarize mean?",
        "a": "สรุป"
    },
    {
        "q": "What does transcript mean?",
        "a": "ใบแสดงผลการเรียน"
    },
    {
        "q": "Which word means \"achievement\"?",
        "a": "achievement"
    },
    {
        "q": "Which word means \"qualification\"?",
        "a": "qualification"
    },
    {
        "q": "Which word means \"diploma\"?",
        "a": "diploma"
    },
    {
        "q": "Which word means \"however\"?",
        "a": "however"
    },
    {
        "q": "What is a certificate?",
        "a": "เกียรติบัตร"
    },
    {
        "q": "What does layout mean?",
        "a": "รูปแบบ / การจัดวาง"
    },
    {
        "q": "What is the meaning of profile?",
        "a": "ประวัติส่วนตัว"
    },
    {
        "q": "Which word means \"committed\"?",
        "a": "committed"
    },
    {
        "q": "What does portfolio mean?",
        "a": "แฟ้มสะสมผลงาน"
    },
    {
        "q": "I want to ________ my ideas to the school project",
        "a": "contribute"
    },
    {
        "q": "Students usually gain practical experience during an internship",
        "a": "internship"
    },
    {
        "q": "What does demonstrate mean?",
        "a": "แสดงให้เห็น"
    },
    {
        "q": "What does summarize mean?",
        "a": "สรุป"
    },
    {
        "q": "An employee who completes assigned tasks and accepts the results of his or her actions is responsible",
        "a": "responsible"
    },
    {
        "q": "What does design mean?",
        "a": "การออกแบบ"
    },
    {
        "q": "What does describe mean?",
        "a": "อธิบาย / บรรยาย"
    },
    {
        "q": "What is the meaning of evidence?",
        "a": "หลักฐาน"
    },
    {
        "q": "Which phrase is used to introduce a conclusion",
        "a": "in conclusion"
    },
    {
        "q": "What does index mean?",
        "a": "ดัชนี"
    },
    {
        "q": "If an applicant has experience that is connected to the job, the experience is relevant",
        "a": "relevant"
    },
    {
        "q": "Which word means therefore",
        "a": "therefore"
    },
    {
        "q": "What is the meaning of cover?",
        "a": "ปก"
    },
    {
        "q": "An employer may consider an applicant's ________ to understand how he or she behaves and interacts with others",
        "a": "personality"
    },
    {
        "q": "What does honor mean?",
        "a": "เกียรติ"
    },
    {
        "q": "What does illustrate mean?",
        "a": "อธิบายด้วยตัวอย่าง"
    },
    {
        "q": "What does table of contents mean?",
        "a": "สารบัญ"
    },
    {
        "q": "Which word means aspiration",
        "a": "aspiration"
    },
    {
        "q": "What does rank mean?",
        "a": "อันดับ"
    },
    {
        "q": "What does conclude mean?",
        "a": "สรุป / ปิดท้าย"
    },
    {
        "q": "What does transcript mean?",
        "a": "ใบแสดงผลการเรียน"
    },
    {
        "q": "What does headline mean?",
        "a": "หัวข้อสำคัญ"
    },
    {
        "q": "Which document usually contains a person's education, work experience, and skills when applying for a job",
        "a": "resume / cv"
    },
    {
        "q": "What does competition mean?",
        "a": "การแข่งขัน"
    },
    {
        "q": "What does qualification mean?",
        "a": "คุณวุฒิ"
    },
    {
        "q": "What does diploma mean?",
        "a": "ประกาศนียบัตร"
    },
    {
        "q": "Which word means however",
        "a": "however"
    },
    {
        "q": "What is a certificate?",
        "a": "เกียรติบัตร"
    },
    {
        "q": "What does layout mean?",
        "a": "รูปแบบ / การจัดวาง"
    },
    {
        "q": "What is the meaning of profile?",
        "a": "ประวัติส่วนตัว"
    },
    {
        "q": "Which word means committed",
        "a": "committed"
    },
    {
        "q": "A student makes a first version of his portfolio before correcting it. this first version is called a draft",
        "a": "draft"
    },
    {
        "q": "Students who take part in a school activity ________ in the activity",
        "a": "participate"
    },
    {
        "q": "What does project mean?",
        "a": "โครงการ"
    },
    {
        "q": "A good job provides an ________ for students to develop their skills",
        "a": "opportunity"
    },
    {
        "q": "What does recommendation mean?",
        "a": "คำแนะนำ / จดหมายแนะนำ"
    }
]

# Create MAP array
MAP = [[q.lower().replace(/[^\w\s]/g, '').replace(/\s+/g, ' '), a] for q, a in quiz_data]

# Print JavaScript array
print("const MAP = [")
for i, (k, v) in enumerate(MAP):
    print(f'    ["{k}","{v}"]', end='')
    if i < len(MAP) - 1:
        print(",")
print("\n];")

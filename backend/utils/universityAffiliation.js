const UNIVERSITY_ID_PATTERN = /^[A-Za-z0-9/-]{4,20}$/

function validateUniversityAffiliation(body = {}) {
  const { universityAffiliation, userCategory, staffCategory } = body
  const rawId = body.universityIdNumber
  const universityIdNumber = typeof rawId === 'string' ? rawId.trim() : ''

  if (!['MEMBER', 'EXTERNAL'].includes(universityAffiliation)) {
    return { error: 'Select whether you are affiliated with the university' }
  }
  if (universityAffiliation === 'EXTERNAL') {
    if ([userCategory, staffCategory, rawId].some((value) => value !== undefined && value !== null && value !== '')) {
      return { error: 'University category and ID fields are not applicable to external users' }
    }
    return { universityAffiliation, userCategory: null, staffCategory: null, universityIdNumber: null }
  }
  if (!['STUDENT', 'STAFF'].includes(userCategory)) {
    return { error: 'Select Student or Staff' }
  }
  if (userCategory === 'STUDENT' && staffCategory !== undefined && staffCategory !== null && staffCategory !== '') {
    return { error: 'Staff category is not applicable to students' }
  }
  if (userCategory === 'STAFF' && !['ACADEMIC', 'NON_ACADEMIC'].includes(staffCategory)) {
    return { error: 'Select a valid staff category' }
  }
  if (!UNIVERSITY_ID_PATTERN.test(universityIdNumber)) {
    return { error: 'University ID must be 4–20 characters using letters, numbers, / or -' }
  }
  return {
    universityAffiliation,
    userCategory,
    staffCategory: userCategory === 'STAFF' ? staffCategory : null,
    universityIdNumber,
  }
}

module.exports = { validateUniversityAffiliation, UNIVERSITY_ID_PATTERN }
const fs = require('fs');
const path = require('path');
const files = [
  'src/views/user/profile/address-new.ejs',
  'src/views/user/profile/address-edit.ejs'
];

for (const file of files) {
  let content = fs.readFileSync(file, 'utf8');

  // Insert getError definition after the opening form tag
  if (!content.includes('const getError =')) {
    content = content.replace(/<form[^>]+>/, match => {
      return match + '\n\n<%\nconst getError = (field) => {\n  return typeof errors !== \'undefined\' && errors ? errors.find(err => err.path === field) : null;\n};\n%>\n';
    });
  }

  // Define fields to update
  const fields = ['fullName', 'phone', 'alternatePhone', 'pincode', 'house', 'street', 'landmark', 'city', 'district', 'state'];

  for (const field of fields) {
    // 1. Add error class conditionally to the input/select
    const inputRegex = new RegExp('(<input[^>]*name=[\"\\\']' + field + '[\"\\\'][^>]*)class=([\"\\\'])([^\"]+)\\2([^>]*>)', 'g');
    content = content.replace(inputRegex, (match, beforeClass, quote, classNames, afterClass) => {
      if (classNames.includes('<%= getError')) return match; 
      return beforeClass + 'class=' + quote + classNames + ' <%= getError(\'' + field + '\') ? \'error\' : \'\' %>' + quote + afterClass;
    });
  }
  
  content = content.replace(/<p class=\"field-error hidden text-xs text-rose-500 mt-1\"><\/p>/g, '');
  
  for (const field of fields) {
    const regex = new RegExp('(<input[^>]*name=[\"\\\']' + field + '[\"\\\'][\\s\\S]*?>)(\\s*<span[^>]*>.*?<\\/span>)?(\\s*<p id=\"pincodeMsg\"[^>]*>.*?<\\/p>)?', 'g');
    content = content.replace(regex, (match, inputHtml, spanHtml, pMsgHtml) => {
        if (inputHtml.includes('type=\"hidden\"') || inputHtml.includes('addr-type-radio')) return match;
        
        let out = inputHtml;
        if (spanHtml) out += spanHtml;
        if (pMsgHtml) out += pMsgHtml;
        
        if (out.includes('<% if(getError')) return out;
        
        out += '\n              <% if(getError(\'' + field + '\')) { %>\n                <p class=\"field-error text-xs text-rose-500 mt-1\"><%= getError(\'' + field + '\').msg %></p>\n              <% } else { %>\n                <p class=\"field-error hidden text-xs text-rose-500 mt-1\"></p>\n              <% } %>';
        
        return out;
    });
  }

  const stateRegex = /(<input[^>]*id="stateDisplay"[^>]*>)/;
  content = content.replace(stateRegex, (match, inputHtml) => {
      if (match.includes('<% if(getError')) return match;
      return match + '\n              <% if(getError(\'state\')) { %>\n                <p class=\"field-error text-xs text-rose-500 mt-1\"><%= getError(\'state\').msg %></p>\n              <% } else { %>\n                <p class=\"field-error hidden text-xs text-rose-500 mt-1\"></p>\n              <% } %>';
  });

  fs.writeFileSync(file, content);
  console.log('Updated', file);
}
